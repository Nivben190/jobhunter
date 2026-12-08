import { and, desc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import { shouldGhost } from "@/domain/stages";
import { channelsFor, notify } from "./alerts";
import { button, emailLayout, appUrl, sendEmail } from "./email";
import { getGmailConnection, runBackfill, startWatch, syncNewMail } from "./gmail";
import { syncWatchedCompany } from "./boards";
import { alertHotMatches, dailyPicks, scorePendingJobs } from "./scoring";
import { autoChangeStage, needsReview } from "./tracking";
import { sendTelegramToUser } from "./telegram";
import { escapeMd } from "./alerts";

const { users, applications, jobs, companies, activity, jobEmails } = schema;

type Log = string[];

async function activeUsers(db: Db) {
  return db.select().from(users).where(eq(users.huntPaused, false));
}

/** Every few hours: new mail fallback, Backfill progress, Watched Company boards, Match Scores, hot-job Alerts. */
/** Vercel Hobby functions stop at 300s; finish comfortably inside that. Every step is resumable next run. */
const RUN_BUDGET_MS = 240_000;

export async function runFrequent(db: Db): Promise<Log> {
  const log: Log = [];
  const deadline = Date.now() + RUN_BUDGET_MS;
  const all = await db.select().from(users);
  for (const [i, u] of all.entries()) {
    // Fair share of what's left for this user (and everyone after them).
    const userDeadline = Date.now() + (deadline - Date.now()) / (all.length - i);
    try {
      const gmail = await getGmailConnection(db, u.id);
      const n = gmail ? await syncNewMail(db, u.id) : 0;
      let fresh = 0, watchedCount = 0, scored = 0;
      if (!u.huntPaused) {
        const watched = await db.select().from(schema.watchedCompanies).where(eq(schema.watchedCompanies.userId, u.id));
        watchedCount = watched.length;
        for (const w of watched) {
          if (Date.now() > userDeadline - 30_000) break;
          fresh += (await syncWatchedCompany(db, u.id, w.id)).newJobIds.length;
        }
        scored = (await scorePendingJobs(db, u.id, 3, userDeadline - 20_000)).scored;
      }
      // The 90-day Backfill is resumable, so it simply gets whatever time remains.
      const left = userDeadline - Date.now() - 10_000;
      const bf = gmail && left > 15_000 ? await runBackfill(db, u.id, 200, left) : { processed: 0, done: !!gmail?.data.backfill?.done };
      log.push(`${u.email}: mail +${n}, backfill ${bf.processed}${bf.done ? " (done)" : ""}`);
      if (u.huntPaused) continue;
      // Hot Match Alerts cover every Source, not just Watched Companies.
      const alerted = await alertHotMatches(db, u.id);
      const watchedLen = watchedCount;
      log.push(`${u.email}: boards ${watchedLen}, new jobs ${fresh}, scored ${scored}, hot alerts ${alerted}`);
    } catch (e) {
      log.push(`${u.email}: ERROR ${e instanceof Error ? e.message : e}`);
    }
  }
  return log;
}

/** Once a day (morning): Ghosted, Follow-up Nudges, Morning Digest, Retention, Gmail watch renewal. */
export async function runDaily(db: Db): Promise<Log> {
  const log: Log = [];
  const now = new Date();
  for (const u of await activeUsers(db)) {
    try {
      const open = await db.select().from(applications).where(and(eq(applications.userId, u.id), inArray(applications.stage, ["applied", "viewed"])));
      let ghosted = 0, nudged = 0;
      for (const a of open) {
        if (shouldGhost(a.stage, a.lastSignalAt, now, u.ghostedDays)) {
          await autoChangeStage(db, u.id, a.id, "ghosted", a.stage, `no reply for ${u.ghostedDays} days`);
          ghosted++;
        } else if (!a.nudgedAt && now.getTime() - a.lastSignalAt.getTime() >= u.nudgeDays * 86400_000) {
          await db.update(applications).set({ nudgedAt: now }).where(eq(applications.id, a.id));
          const [j] = await db.select({ title: jobs.title, company: companies.name }).from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId)).where(eq(jobs.id, a.jobId));
          await notify(db, u.id, { kind: "nudge", title: `Follow up with ${j.company}?`, body: `${j.title} — no reply for ${Math.floor((now.getTime() - a.lastSignalAt.getTime()) / 86400_000)} days`, url: `/applications?open=${a.id}` });
          nudged++;
        }
      }
      await sendDigest(db, u.id);
      log.push(`${u.email}: ghosted ${ghosted}, nudges ${nudged}, digest sent`);
    } catch (e) {
      log.push(`${u.email}: ERROR ${e instanceof Error ? e.message : e}`);
    }
  }
  // Retention: Job Email bodies older than 12 months are trimmed; extracted Signals stay.
  const trimmed = await db.update(jobEmails).set({ body: null })
    .where(and(isNotNull(jobEmails.body), lt(jobEmails.receivedAt, new Date(now.getTime() - 365 * 86400_000)))).returning({ id: jobEmails.id });
  log.push(`retention: trimmed ${trimmed.length}`);
  // Gmail push watches expire after 7 days.
  for (const u of await db.select().from(users)) {
    const c = await getGmailConnection(db, u.id);
    if (c && (c.data.watchExpiresAt ?? 0) < now.getTime() + 2 * 86400_000) await startWatch(db, u.id).catch(() => {});
  }
  return log;
}

/** Applications due a Follow-up Nudge (shown on Today and in the Digest). */
export async function pendingNudges(db: Db, userId: string) {
  return db.select({ id: applications.id, appliedAt: applications.appliedAt, lastSignalAt: applications.lastSignalAt, title: jobs.title, company: companies.name })
    .from(applications).innerJoin(jobs, eq(jobs.id, applications.jobId)).innerJoin(companies, eq(companies.id, applications.companyId))
    .where(and(eq(applications.userId, userId), isNotNull(applications.nudgedAt), inArray(applications.stage, ["applied", "viewed"])))
    .orderBy(applications.lastSignalAt);
}

export function followUpDraft(n: { company: string; title: string; appliedAt: Date }, userName: string) {
  const when = n.appliedAt.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  return `Hi,\n\nI applied for the ${n.title} position at ${n.company} on ${when} and wanted to follow up. I'm still very interested in the role and would be glad to share anything else that would help.\n\nThanks for your time,\n${userName}`;
}

export async function sendDigest(db: Db, userId: string) {
  const [u] = await db.select().from(users).where(eq(users.id, userId));
  const ch = channelsFor(u.alertPrefs, "digest");
  if (!ch.length) return;
  const picks = await dailyPicks(db, userId);
  const changes = await db.select().from(activity).where(and(eq(activity.userId, userId), isNull(activity.undoneAt), gte(activity.createdAt, new Date(Date.now() - 86400_000)))).orderBy(desc(activity.createdAt));
  const nudges = await pendingNudges(db, userId);
  const review = await needsReview(db, userId);
  if (!picks.length && !changes.length && !nudges.length && !review.length) return;
  const weekApplied = (await db.select({ id: applications.id }).from(applications)
    .where(and(eq(applications.userId, userId), gte(applications.appliedAt, new Date(Date.now() - 7 * 86400_000))))).length;
  const goalLine = `This week: ${weekApplied}/${u.weeklyGoal} applications${weekApplied >= u.weeklyGoal ? " — goal reached!" : ""}`;

  if (ch.includes("email")) {
    const li = (s: string) => `<li style="margin:4px 0">${s}</li>`;
    const html = emailLayout(`Good morning, ${u.name}`, [
      `<p style="color:#4f46e5;font-weight:600">${goalLine}</p>`,
      picks.length ? `<h3>Daily Picks</h3><ul>${picks.map((p) => li(`<b>${p.score}</b> · ${p.company} — ${p.url ? `<a href="${p.url}">${p.title}</a>` : p.title}<br><span style="color:#71717a">${p.reason ?? ""}</span>`)).join("")}</ul>` : "",
      changes.length ? `<h3>Overnight</h3><ul>${changes.map((c) => li(c.description)).join("")}</ul>` : "",
      nudges.length ? `<h3>Follow up</h3><ul>${nudges.map((n) => li(`${n.company} · ${n.title}`)).join("")}</ul>` : "",
      review.length ? `<p>${review.length} item(s) waiting in <b>Needs Review</b>.</p>` : "",
      button(appUrl("/"), "Open Today"),
    ].join(""));
    await sendEmail(u.email, `Your job hunt today: ${picks.length} picks${changes.length ? `, ${changes.length} updates` : ""}`, html).catch((e) => console.error("[digest] email", e));
  }
  if (ch.includes("telegram")) {
    const lines = [
      `*Good morning, ${escapeMd(u.name)}*`,
      escapeMd(goalLine),
      picks.length ? `\n*Daily Picks*\n${picks.slice(0, 5).map((p) => `${p.score} · ${escapeMd(`${p.company} — ${p.title}`)}`).join("\n")}` : "",
      changes.length ? `\n*Overnight*\n${changes.slice(0, 8).map((c) => escapeMd(`• ${c.description}`)).join("\n")}` : "",
      nudges.length ? `\n*Follow up*\n${nudges.slice(0, 5).map((n) => escapeMd(`• ${n.company} · ${n.title}`)).join("\n")}` : "",
      review.length ? `\n${escapeMd(`${review.length} in Needs Review`)}` : "",
      escapeMd(appUrl("/")),
    ];
    await sendTelegramToUser(db, userId, lines.filter(Boolean).join("\n")).catch((e) => console.error("[digest] telegram", e));
  }
}
