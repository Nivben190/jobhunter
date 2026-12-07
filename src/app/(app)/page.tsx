import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { CopyButton } from "@/components/copy-button";
import { IconAlert, IconMail, IconSpark, IconUndo } from "@/components/icons";
import { JobCard } from "@/components/job-card";
import { StageBadge, timeAgo } from "@/components/stage";
import { requireUser } from "@/server/auth";
import { getGmailConnection } from "@/server/gmail";
import { followUpDraft, pendingNudges } from "@/server/scheduler";
import { dailyPicks, getProfile } from "@/server/scoring";
import { needsReview } from "@/server/tracking";
import { nudgeDoneAction, resolveReviewAction, setHuntPausedAction, undoAction } from "./actions";

export const metadata = { title: "Today" };

export default async function TodayPage() {
  const user = await requireUser();
  const db = await getDb();
  const weekAgo = new Date(Date.now() - 7 * 86400_000);

  const [picks, nudges, review, gmail, profile, alerts, recent, weekApps, weekSignals] = await Promise.all([
    dailyPicks(db, user.id),
    pendingNudges(db, user.id),
    needsReview(db, user.id),
    getGmailConnection(db, user.id),
    getProfile(db, user.id),
    db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, user.id),
      inArray(schema.notifications.kind, ["interview", "offer", "recruiter_outreach", "hot_job"]), gte(schema.notifications.createdAt, weekAgo)))
      .orderBy(desc(schema.notifications.createdAt)).limit(5),
    db.select().from(schema.activity).where(and(eq(schema.activity.userId, user.id), isNull(schema.activity.undoneAt)))
      .orderBy(desc(schema.activity.createdAt)).limit(8),
    db.select({ id: schema.applications.id }).from(schema.applications).where(and(eq(schema.applications.userId, user.id), gte(schema.applications.appliedAt, weekAgo))),
    db.select({ kind: schema.signals.kind }).from(schema.signals).where(and(eq(schema.signals.userId, user.id), gte(schema.signals.occurredAt, weekAgo))),
  ]);
  const viewed = weekSignals.filter((s) => s.kind === "viewed").length;
  const interviews = weekSignals.filter((s) => s.kind === "interview").length;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: user.timezone }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">{greeting}, {user.name.split(" ")[0]}</h1>
        <p className="muted mt-1 text-sm">
          This week: <b className="text-zinc-900 dark:text-zinc-100">{weekApps.length}</b> applied · <b className="text-zinc-900 dark:text-zinc-100">{viewed}</b> viewed · <b className="text-zinc-900 dark:text-zinc-100">{interviews}</b> interview{interviews === 1 ? "" : "s"}
        </p>
      </div>

      {user.huntPaused && (
        <div className="card flex items-center gap-3 border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950/40">
          <p className="flex-1 text-sm">Your hunt is paused — no picks, nudges or digests. Congratulations! 🎉</p>
          <form action={setHuntPausedAction.bind(null, false)}><button className="btn-secondary btn-sm">Resume hunt</button></form>
        </div>
      )}

      {(!gmail || !profile) && (
        <div className="card p-5">
          <h2 className="h2 mb-3">Finish setting up</h2>
          <ul className="space-y-2 text-sm">
            <li className="flex items-center gap-2">{gmail ? "✅" : "⬜"} <Link href="/settings#connections" className="hover:underline">Connect Gmail</Link> <span className="muted">— applications and replies get tracked automatically</span></li>
            <li className="flex items-center gap-2">{profile ? "✅" : "⬜"} <Link href="/settings#profile" className="hover:underline">Fill in your Search Profile + CV</Link> <span className="muted">— powers Match Scores and Daily Picks</span></li>
            <li className="flex items-center gap-2">⬜ <Link href="/jobs#watched" className="hover:underline">Watch a few companies</Link> <span className="muted">— jobs straight from their careers pages</span></li>
          </ul>
        </div>
      )}

      {alerts.length > 0 && (
        <section className="space-y-2">
          {alerts.map((a) => (
            <Link key={a.id} href={a.url ?? "/"} className="card flex items-center gap-3 border-amber-200 bg-amber-50/60 p-3 hover:bg-amber-50 dark:border-amber-900/60 dark:bg-amber-950/30">
              <IconAlert className="h-5 w-5 text-amber-600" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{a.title}</p>{a.body && <p className="muted truncate text-xs">{a.body}</p>}</div>
              <span className="text-xs text-zinc-400">{timeAgo(a.createdAt)}</span>
            </Link>
          ))}
        </section>
      )}

      {review.length > 0 && (
        <section>
          <h2 className="h2 mb-3 flex items-center gap-2">Needs Review <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">{review.length}</span></h2>
          <div className="space-y-2">
            {review.map((r) => (
              <div key={r.id} className="card p-4">
                <div className="flex items-start gap-3">
                  <IconMail className="mt-0.5 h-4 w-4 text-zinc-400" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{r.companyName}{r.roleTitle ? ` · ${r.roleTitle}` : ""} — <span className="capitalize">{r.kind.replace("_", " ")}</span></p>
                    <p className="muted text-xs">{r.summary} · {r.reviewReason}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.candidateApps.map((a) => (
                    <form key={a.id} action={resolveReviewAction.bind(null, r.id, a.id)}>
                      <button className="btn-secondary btn-sm">It's {a.title} <StageBadge stage={a.stage} /></button>
                    </form>
                  ))}
                  <form action={resolveReviewAction.bind(null, r.id, "new")}><button className="btn-ghost btn-sm">New Application</button></form>
                  <form action={resolveReviewAction.bind(null, r.id, "dismiss")}><button className="btn-ghost btn-sm">Ignore</button></form>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!user.huntPaused && (
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="h2 flex items-center gap-2"><IconSpark className="h-4 w-4 text-accent-500" />Daily Picks</h2>
            <Link href="/jobs" className="text-sm text-accent-600 hover:underline">All jobs →</Link>
          </div>
          {picks.length === 0 ? (
            <div className="card muted p-8 text-center text-sm">
              No picks yet. They appear once jobs arrive (LinkedIn alert emails, Watched Companies) and are scored against your Search Profile. Only matches of 60+ are shown.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">{picks.map((p) => <JobCard key={p.id} job={p} />)}</div>
          )}
        </section>
      )}

      {nudges.length > 0 && !user.huntPaused && (
        <section>
          <h2 className="h2 mb-3">Follow up</h2>
          <div className="space-y-2">
            {nudges.map((n) => (
              <div key={n.id} className="card flex flex-wrap items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{n.company} · {n.title}</p>
                  <p className="muted text-xs">Applied {timeAgo(n.appliedAt)} · no reply since {timeAgo(n.lastSignalAt)}</p>
                </div>
                <CopyButton text={followUpDraft(n, user.name)} label="Copy follow-up" />
                <form action={nudgeDoneAction.bind(null, n.id)}><button className="btn-ghost btn-sm">Sent ✓</button></form>
              </div>
            ))}
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section>
          <h2 className="h2 mb-3">Activity</h2>
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {recent.map((a) => (
              <div key={a.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <span className="flex-1">{a.description}</span>
                <span className="text-xs text-zinc-400">{timeAgo(a.createdAt)}</span>
                {a.undo.type !== "none" && (
                  <form action={undoAction.bind(null, a.id)}>
                    <button className="btn-ghost btn-sm" title="Undo"><IconUndo className="h-3.5 w-3.5" />Undo</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
