"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { STAGES, type AlertKind, type AlertPrefs, type Channel, type Stage } from "@/db/schema";
import { decrypt, encrypt, hashPassword, newTotpSecret, verifyPassword, verifyTotp } from "@/lib/crypto";
import { createInvite, destroySession, issueToken, requireAdmin, requireUser } from "@/server/auth";
import { detectBoard, guessBoard, syncWatchedCompany } from "@/server/boards";
import { disconnectGmail, runBackfill, syncNewMail } from "@/server/gmail";
import { generatePrepSheet, scheduleInterview } from "@/server/prep";
import { AiUnavailable } from "@/server/ai";
import { getApplyKit } from "@/server/apply-kit";
import { alertHotMatches, scorePendingJobs } from "@/server/scoring";
import type { ApplicantInfo, ApplyKit } from "@/db/schema";
import {
  createApplication, findOrCreateCompany, resolveReview, setStage, undoActivity, upsertJob,
} from "@/server/tracking";

type State = { error?: string; ok?: string } | undefined;
const refresh = () => revalidatePath("/", "layout");

async function ctx() {
  const user = await requireUser();
  return { user, db: await getDb() };
}

// ---------- Jobs & applying ----------

export async function markAppliedAction(jobId: string) {
  const { user, db } = await ctx();
  const [job] = await db.select().from(schema.jobs).where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.userId, user.id)));
  if (!job) return;
  const [src] = await db.select().from(schema.jobSources).where(eq(schema.jobSources.jobId, jobId));
  await createApplication(db, user.id, jobId, { source: src?.source ?? "manual", auto: false });
  refresh();
}

export async function saveJobAction(jobId: string, saved: boolean) {
  const { user, db } = await ctx();
  await db.update(schema.jobs).set({ savedAt: saved ? new Date() : null }).where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.userId, user.id)));
  refresh();
}

export async function dismissJobAction(jobId: string) {
  const { user, db } = await ctx();
  await db.update(schema.jobs).set({ dismissedAt: new Date(), savedAt: null }).where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.userId, user.id)));
  refresh();
}

/** Apply Kit for one Job (cached per Search Profile version; `refresh` rewrites it). */
export async function applyKitAction(jobId: string, refresh = false): Promise<{ kit?: ApplyKit; error?: string }> {
  const { user, db } = await ctx();
  try {
    return { kit: await getApplyKit(db, user.id, jobId, { refresh }) };
  } catch (e) {
    if (e instanceof AiUnavailable && e.retryable) {
      return { error: /quota/i.test(e.message)
        ? "Today's free AI quota is used up. Apply Kits work again tomorrow."
        : "Gemini (free tier) is overloaded right now. These spikes usually pass within a minute — try again shortly." };
    }
    return { error: e instanceof Error ? e.message : "Couldn't write the Apply Kit" };
  }
}

export async function addApplicationAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  const p = z.object({ company: z.string().trim().min(1, "Company is required"), title: z.string().trim().min(1, "Role is required"), url: z.string().trim().optional(), location: z.string().trim().optional() })
    .safeParse(Object.fromEntries(form));
  if (!p.success) return { error: p.error.issues[0].message };
  const { job } = await upsertJob(db, user.id, { companyName: p.data.company, title: p.data.title, url: p.data.url || null, location: p.data.location || null, source: "manual" });
  const already = await db.select().from(schema.applications).where(eq(schema.applications.jobId, job.id));
  if (already.length) return { error: "You already track this Application" };
  await createApplication(db, user.id, job.id, { source: "manual", auto: false });
  refresh();
  return { ok: `Added ${p.data.company} · ${p.data.title}` };
}

// ---------- Applications ----------

export async function setStageAction(applicationId: string, stage: Stage) {
  if (!STAGES.includes(stage)) return;
  const { user, db } = await ctx();
  await setStage(db, user.id, applicationId, stage);
  refresh();
}

export async function deleteApplicationAction(applicationId: string) {
  const { user, db } = await ctx();
  await db.delete(schema.applications).where(and(eq(schema.applications.id, applicationId), eq(schema.applications.userId, user.id)));
  refresh();
}

export async function undoAction(activityId: string) {
  const { user, db } = await ctx();
  await undoActivity(db, user.id, activityId);
  refresh();
}

export async function resolveReviewAction(signalId: string, choice: string) {
  const { user, db } = await ctx();
  await resolveReview(db, user.id, signalId, choice === "new" ? { create: true } : choice === "dismiss" ? { dismiss: true } : { applicationId: choice });
  refresh();
}

export async function nudgeDoneAction(applicationId: string) {
  const { user, db } = await ctx();
  // Following up restarts the silence clock.
  await db.update(schema.applications).set({ nudgedAt: null, lastSignalAt: new Date() })
    .where(and(eq(schema.applications.id, applicationId), eq(schema.applications.userId, user.id)));
  refresh();
}

export async function updateApplicationAction(applicationId: string, form: FormData) {
  const { user, db } = await ctx();
  await db.update(schema.applications).set({ salaryExpectation: String(form.get("salary") ?? "").trim() || null, updatedAt: new Date() })
    .where(and(eq(schema.applications.id, applicationId), eq(schema.applications.userId, user.id)));
  refresh();
}

async function ownApp(db: Awaited<ReturnType<typeof getDb>>, userId: string, applicationId: string) {
  const [a] = await db.select().from(schema.applications).where(and(eq(schema.applications.id, applicationId), eq(schema.applications.userId, userId)));
  if (!a) throw new Error("Not found");
  return a;
}

export async function addNoteAction(applicationId: string, form: FormData) {
  const { user, db } = await ctx();
  await ownApp(db, user.id, applicationId);
  const body = String(form.get("body") ?? "").trim();
  if (body) await db.insert(schema.notes).values({ userId: user.id, applicationId, body });
  refresh();
}

export async function deleteNoteAction(noteId: string) {
  const { user, db } = await ctx();
  await db.delete(schema.notes).where(and(eq(schema.notes.id, noteId), eq(schema.notes.userId, user.id)));
  refresh();
}

export async function addContactAction(applicationId: string, form: FormData) {
  const { user, db } = await ctx();
  const a = await ownApp(db, user.id, applicationId);
  const name = String(form.get("name") ?? "").trim();
  if (!name) return;
  const s = (k: string) => String(form.get(k) ?? "").trim() || null;
  await db.insert(schema.contacts).values({
    userId: user.id, applicationId, companyId: a.companyId, name, kind: (s("kind") as "recruiter" | "hiring_manager" | "other") ?? "recruiter",
    title: s("title"), email: s("email"), phone: s("phone"), linkedinUrl: s("linkedin"),
  });
  refresh();
}

export async function deleteContactAction(contactId: string) {
  const { user, db } = await ctx();
  await db.delete(schema.contacts).where(and(eq(schema.contacts.id, contactId), eq(schema.contacts.userId, user.id)));
  refresh();
}

export async function addInterviewAction(applicationId: string, form: FormData) {
  const { user, db } = await ctx();
  await ownApp(db, user.id, applicationId);
  const when = String(form.get("when") ?? "");
  const kind = String(form.get("kind") ?? "other") as typeof schema.interviews.$inferInsert.kind;
  await scheduleInterview(db, user.id, applicationId, { kind, scheduledAt: when ? new Date(when) : null, addToCalendar: form.get("calendar") === "on" });
  refresh();
}

export async function deleteInterviewAction(interviewId: string) {
  const { user, db } = await ctx();
  await db.delete(schema.interviews).where(and(eq(schema.interviews.id, interviewId), eq(schema.interviews.userId, user.id)));
  refresh();
}

export async function prepSheetAction(interviewId: string): Promise<State> {
  const { user, db } = await ctx();
  try {
    await generatePrepSheet(db, user.id, interviewId);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't generate the Prep Sheet" };
  }
  refresh();
  return { ok: "Prep Sheet ready" };
}

// ---------- Search Profile ----------

const list = (v: FormDataEntryValue | null) => String(v ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

export async function saveProfileAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  let cvText: string | undefined;
  let cvFileName: string | undefined;
  const file = form.get("cv");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5 * 1024 * 1024) return { error: "CV must be under 5 MB" };
    const buf = new Uint8Array(await file.arrayBuffer());
    if (file.name.toLowerCase().endsWith(".pdf")) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const { text } = await extractText(await getDocumentProxy(buf), { mergePages: true });
      cvText = text;
    } else {
      cvText = new TextDecoder().decode(buf);
    }
    cvFileName = file.name;
    if (!cvText?.trim()) return { error: "Couldn't read text from that file. Try a text-based PDF or .txt" };
  }
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const applicant: ApplicantInfo = Object.fromEntries(
    (["firstName", "lastName", "email", "phone", "city", "linkedin", "github", "website"] as const).map((k) => [k, text(`applicant.${k}`)]).filter(([, v]) => v),
  );
  const searchUrls = String(form.get("searchUrls") ?? "").split(/\s+/).map((u) => u.trim()).filter((u) => /^https:\/\/(www\.linkedin\.com\/jobs\/|my\.greenhouse\.io\/jobs)/.test(u)).slice(0, 8);
  const values = {
    applicant, searchUrls,
    targetTitles: list(form.get("targetTitles")), locations: list(form.get("locations")), remoteOk: form.get("remoteOk") === "on",
    seniority: String(form.get("seniority") ?? "").trim() || null, mustHaves: list(form.get("mustHaves")), dealBreakers: list(form.get("dealBreakers")),
    ...(cvText !== undefined ? { cvText, cvFileName } : {}),
  };
  const [existing] = await db.select().from(schema.searchProfiles).where(eq(schema.searchProfiles.userId, user.id));
  if (existing) await db.update(schema.searchProfiles).set({ ...values, version: existing.version + 1, updatedAt: new Date() }).where(eq(schema.searchProfiles.userId, user.id));
  else await db.insert(schema.searchProfiles).values({ userId: user.id, ...values });
  refresh();
  return { ok: "Search Profile saved. Match Scores will refresh on the next run." };
}

export async function rescoreNowAction(): Promise<State> {
  const { user, db } = await ctx();
  const r = await scorePendingJobs(db, user.id, 2);
  refresh();
  return { ok: `Scored ${r.scored} job(s)` };
}

// ---------- Watched Companies ----------

export async function addWatchedAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  const input = String(form.get("input") ?? "").trim();
  const name = String(form.get("name") ?? "").trim();
  if (!input && !name) return { error: "Enter a careers page URL or company name" };
  const found = (input ? await detectBoard(input) : null) ?? (name || input ? await guessBoard(name || input) : null);
  if (!found) return { error: "Couldn't find a Greenhouse, Lever, Ashby, Comeet, Workable, SmartRecruiters or Recruitee board there. Paste the company's careers page URL." };
  const company = await findOrCreateCompany(db, user.id, name || found.token);
  const [w] = await db.insert(schema.watchedCompanies).values({ userId: user.id, companyId: company.id, board: found.board, boardToken: found.token, careersUrl: input.startsWith("http") ? input : null })
    .onConflictDoNothing().returning();
  if (!w) return { error: "Already watching that board" };
  const r = await syncWatchedCompany(db, user.id, w.id);
  refresh();
  return r.error ? { error: `Added, but the first check failed: ${r.error}` } : { ok: `Watching ${company.name} on ${found.board}` };
}

export async function removeWatchedAction(id: string) {
  const { user, db } = await ctx();
  await db.delete(schema.watchedCompanies).where(and(eq(schema.watchedCompanies.id, id), eq(schema.watchedCompanies.userId, user.id)));
  refresh();
}

export async function syncWatchedAction(id: string) {
  const { user, db } = await ctx();
  await syncWatchedCompany(db, user.id, id);
  refresh();
}

// ---------- Connections ----------

export async function disconnectGmailAction() {
  const { user, db } = await ctx();
  await disconnectGmail(db, user.id);
  refresh();
}

export async function syncMailNowAction(): Promise<State> {
  const { user, db } = await ctx();
  try {
    const n = await syncNewMail(db, user.id);
    const bf = await runBackfill(db, user.id, 40, 50_000);
    refresh();
    return { ok: `Checked ${n} new and ${bf.processed} older message(s)${bf.done ? "" : " — Backfill continues automatically"}` };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Sync failed" };
  }
}

export async function telegramLinkAction(): Promise<string> {
  const { user } = await ctx();
  const code = await issueToken(user.id, "telegram_link", 15, Math.random().toString(36).slice(2, 10));
  return `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}?start=${code}`;
}

export async function removeConnectionAction(id: string) {
  const { user, db } = await ctx();
  await db.delete(schema.connections).where(and(eq(schema.connections.id, id), eq(schema.connections.userId, user.id)));
  refresh();
}

export async function extensionPairingCodeAction(): Promise<string> {
  const { user } = await ctx();
  const code = Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
  await issueToken(user.id, "extension_pairing", 10, code);
  return code;
}

export async function savePushSubscriptionAction(sub: { endpoint: string; keys: { p256dh: string; auth: string } }) {
  const { user, db } = await ctx();
  await db.delete(schema.connections).where(and(eq(schema.connections.provider, "webpush"), eq(schema.connections.lookupKey, sub.endpoint)));
  await db.insert(schema.connections).values({ userId: user.id, provider: "webpush", lookupKey: sub.endpoint, label: "This browser", data: sub as unknown as Record<string, unknown> });
  refresh();
}

// ---------- Alerts ----------

export async function saveAlertPrefsAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  const kinds: AlertKind[] = ["interview", "offer", "recruiter_outreach", "hot_job", "digest", "nudge", "stage_change"];
  const channels: Channel[] = ["inapp", "push", "telegram", "email"];
  const prefs: AlertPrefs = {};
  for (const k of kinds) prefs[k] = Object.fromEntries(channels.map((c) => [c, form.get(`${k}.${c}`) === "on"]));
  const hour = (k: string) => (form.get(k) === "" || form.get(k) == null ? null : Math.max(0, Math.min(23, Number(form.get(k)))));
  await db.update(schema.users).set({
    alertPrefs: prefs, quietStartHour: hour("quietStart"), quietEndHour: hour("quietEnd"),
    ghostedDays: Math.max(3, Number(form.get("ghostedDays")) || 21), nudgeDays: Math.max(2, Number(form.get("nudgeDays")) || 10),
    hotScore: Math.max(50, Math.min(100, Number(form.get("hotScore")) || 85)), weeklyGoal: Math.max(1, Math.min(100, Number(form.get("weeklyGoal")) || 10)),
    timezone: String(form.get("timezone") || user.timezone),
  }).where(eq(schema.users.id, user.id));
  refresh();
  return { ok: "Saved" };
}

// ---------- Account & security ----------

export async function start2faAction(): Promise<{ secret: string; uri: string; qr: string }> {
  const { user, db } = await ctx();
  const secret = newTotpSecret();
  await db.update(schema.users).set({ totpSecret: encrypt(secret), totpEnabled: false }).where(eq(schema.users.id, user.id));
  const { totpUri } = await import("@/lib/crypto");
  const uri = totpUri(secret, user.email);
  const QR = await import("qrcode");
  return { secret, uri, qr: await QR.toDataURL(uri, { margin: 1, width: 200 }) };
}

export async function confirm2faAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!u.totpSecret || !verifyTotp(decrypt(u.totpSecret), String(form.get("code") ?? ""))) return { error: "That code didn't work" };
  await db.update(schema.users).set({ totpEnabled: true }).where(eq(schema.users.id, user.id));
  refresh();
  return { ok: "Two-factor authentication is on" };
}

export async function disable2faAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  if (!(await verifyPassword(String(form.get("password") ?? ""), user.passwordHash))) return { error: "Wrong password" };
  await db.update(schema.users).set({ totpEnabled: false, totpSecret: null }).where(eq(schema.users.id, user.id));
  refresh();
  return { ok: "Two-factor authentication is off" };
}

export async function changePasswordAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  if (!(await verifyPassword(String(form.get("current") ?? ""), user.passwordHash))) return { error: "Current password is wrong" };
  const next = String(form.get("password") ?? "");
  if (next.length < 10) return { error: "New password must be at least 10 characters" };
  await db.update(schema.users).set({ passwordHash: await hashPassword(next) }).where(eq(schema.users.id, user.id));
  return { ok: "Password changed" };
}

export async function setHuntPausedAction(paused: boolean) {
  const { user, db } = await ctx();
  await db.update(schema.users).set({ huntPaused: paused }).where(eq(schema.users.id, user.id));
  refresh();
}

export async function deleteAccountAction(_: State, form: FormData): Promise<State> {
  const { user, db } = await ctx();
  if (form.get("confirm") !== "DELETE") return { error: 'Type DELETE to confirm' };
  if (!(await verifyPassword(String(form.get("password") ?? ""), user.passwordHash))) return { error: "Wrong password" };
  await disconnectGmail(db, user.id).catch(() => {});
  if (user.isAdmin) {
    const others = await db.select({ id: schema.users.id }).from(schema.users);
    if (others.length > 1) return { error: "You're the Admin. Remove the other Users first (Settings → Invites)." };
  }
  await destroySession();
  // Every user-owned table cascades from users: Applications, Job Emails, CV, Contacts, tokens — all gone.
  await db.delete(schema.users).where(eq(schema.users.id, user.id));
  redirect("/login");
}

// ---------- Admin ----------

export async function inviteAction(_: State, form: FormData): Promise<State> {
  const admin = await requireAdmin();
  const email = z.string().trim().toLowerCase().email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email" };
  const db = await getDb();
  const [exists] = await db.select().from(schema.users).where(eq(schema.users.email, email.data));
  if (exists) return { error: "That person already has an account" };
  const token = await createInvite(admin.id, email.data);
  refresh();
  return { ok: `Invite sent. Also add ${email.data} as a test user in Google Cloud (OAuth consent screen). Link: ${process.env.APP_URL || "http://localhost:3000"}/register?invite=${token}` };
}

export async function removeUserAction(userId: string) {
  const admin = await requireAdmin();
  if (userId === admin.id) return;
  const db = await getDb();
  await disconnectGmail(db, userId).catch(() => {});
  await db.delete(schema.users).where(eq(schema.users.id, userId));
  refresh();
}

export async function revokeInviteAction(inviteId: string) {
  await requireAdmin();
  const db = await getDb();
  await db.delete(schema.invites).where(eq(schema.invites.id, inviteId));
  refresh();
}

// ---------- Feed refresh ("Get latest jobs") ----------

/** Pulls the latest from every server-side Source now: Watched Company boards, new mail, then scores a batch. */
export async function refreshFeedAction(): Promise<{ ok?: string; error?: string }> {
  const { user, db } = await ctx();
  const started = Date.now();
  let newJobs = 0, closed = 0, mail = 0, scored = 0;
  const watched = await db.select().from(schema.watchedCompanies).where(eq(schema.watchedCompanies.userId, user.id));
  for (const w of watched) {
    if (Date.now() - started > 40_000) break;
    const r = await syncWatchedCompany(db, user.id, w.id);
    newJobs += r.newJobIds.length;
    closed += r.closed ?? 0;
  }
  try { mail = await syncNewMail(db, user.id); } catch { /* Gmail not connected or expired — shown in Settings */ }
  try { scored = (await scorePendingJobs(db, user.id, 1)).scored; } catch { /* AI busy — next run */ }
  const hot = await alertHotMatches(db, user.id);
  refresh();
  const parts = [`${watched.length} careers board${watched.length === 1 ? "" : "s"} checked`, `${newJobs} new job${newJobs === 1 ? "" : "s"}`];
  if (closed) parts.push(`${closed} closed removed`);
  if (mail) parts.push(`${mail} new email${mail === 1 ? "" : "s"}`);
  if (scored) parts.push(`${scored} scored`);
  if (hot) parts.push(`${hot} hot match${hot === 1 ? "" : "es"}`);
  return { ok: parts.join(" · ") };
}
