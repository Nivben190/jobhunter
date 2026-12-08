import { and, desc, eq, gte, isNotNull, isNull, notInArray, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { Db } from "@/db";
import { getDb, schema } from "@/db";
import { BOARDS, SIGNAL_KINDS, type Source } from "@/db/schema";
import { randomToken, sha256 } from "@/lib/crypto";
import { applicantFor, getApplyKit } from "./apply-kit";
import { consumeToken } from "./auth";
import { getProfile, scoreAndAlert } from "./scoring";
import { createApplication, findOrCreateCompany, recordSignal, upsertJob } from "./tracking";

/** API for the read-only Chrome extension (ADR 0001). Auth: "Authorization: Bearer <extension token>". */

export async function pairExtension(code: string, label: string) {
  const userId = await consumeToken(code.trim().toUpperCase(), "extension_pairing");
  if (!userId) return null;
  const token = randomToken();
  const db = await getDb();
  await db.insert(schema.connections).values({ userId, provider: "extension", label: label.slice(0, 60) || "Chrome", lookupKey: sha256(token), data: {} });
  return token;
}

export async function extensionUser(req: Request): Promise<{ db: Db; userId: string; connectionId: string } | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = await getDb();
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.provider, "extension"), eq(schema.connections.lookupKey, sha256(token))));
  if (!c) return null;
  await db.update(schema.connections).set({ data: { ...c.data, lastSyncAt: Date.now() } }).where(eq(schema.connections.id, c.id));
  return { db, userId: c.userId, connectionId: c.id };
}

export const unauthorized = () => NextResponse.json({ error: "Not paired" }, { status: 401 });

export const TrackBody = z.object({
  companyName: z.string().min(1), title: z.string().min(1), location: z.string().nullish(), url: z.string().nullish(),
  description: z.string().nullish(), source: z.enum(["linkedin", ...BOARDS, "extension"]).default("extension"),
  externalId: z.string().nullish(), applied: z.boolean().default(false),
  /** true = the extension saw the User submit this application form (logged in Activity, undoable) */
  detected: z.boolean().default(false),
});

export async function trackJob(db: Db, userId: string, b: z.input<typeof TrackBody>) {
  const { job, created } = await upsertJob(db, userId, { ...b, source: b.source ?? "extension", description: b.description?.slice(0, 20000) ?? null });
  let applicationId: string | null = null;
  if (b.applied) {
    const source = (b.source ?? "extension") as Source;
    applicationId = (await createApplication(db, userId, job.id, b.detected
      ? { source, auto: true, reason: "the application form you submitted" }
      : { source, auto: false })).application.id;
  }
  else if (!job.savedAt) await db.update(schema.jobs).set({ savedAt: new Date() }).where(eq(schema.jobs.id, job.id));
  return { jobId: job.id, created, applicationId };
}

export const PortalBody = z.object({
  portal: z.enum(["mygreenhouse", "linkedin_applied", "linkedin_notifications"]),
  items: z.array(z.object({
    companyName: z.string().min(1), roleTitle: z.string().nullish(), kind: z.enum(SIGNAL_KINDS),
    occurredAt: z.string().nullish(), url: z.string().nullish(), externalId: z.string().nullish(), summary: z.string().nullish(),
  })).max(500),
});

/** Portal snapshots arrive repeatedly; a Signal is recorded once per (source, company, role, kind). */
export async function syncPortal(db: Db, userId: string, b: z.infer<typeof PortalBody>) {
  const source: Source = b.portal === "mygreenhouse" ? "greenhouse" : "linkedin";
  let recorded = 0;
  for (const it of b.items) {
    const role = it.roleTitle?.trim() || null;
    const seen = await db.select({ role: schema.signals.roleTitle }).from(schema.signals).where(and(
      eq(schema.signals.userId, userId), eq(schema.signals.source, source), eq(schema.signals.companyName, it.companyName), eq(schema.signals.kind, it.kind),
    ));
    if (seen.some((s) => (s.role ?? null) === role)) continue;
    const when = it.occurredAt ? new Date(it.occurredAt) : new Date();
    const silent = b.portal === "mygreenhouse" && it.kind === "rejected";
    await recordSignal(db, userId, {
      kind: it.kind, companyName: it.companyName, roleTitle: role, source, jobUrl: it.url ?? null, externalId: it.externalId ?? null,
      occurredAt: Number.isNaN(when.getTime()) ? new Date() : when,
      summary: it.summary ?? (silent ? "Marked inactive in MyGreenhouse (silent rejection)" : `${it.kind} (from ${b.portal.replace("_", " ")})`),
    });
    recorded++;
  }
  return { recorded };
}

const isoDate = (s: string | null | undefined) => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };

export const JobsBody = z.object({
  /** linkedin = recommended jobs on linkedin.com/jobs; greenhouse = the User's own MyGreenhouse job search */
  source: z.enum(["linkedin", "greenhouse"]).default("linkedin"),
  items: z.array(z.object({
    companyName: z.string().min(1).max(120), title: z.string().min(1).max(200), location: z.string().nullish(),
    url: z.string().nullish(), externalId: z.string().nullish(), postedAt: z.string().nullish(), closed: z.boolean().optional(),
    workplace: z.string().max(20).nullish(),
  })).max(300),
});

/** Jobs seen in lists (LinkedIn recommendations, MyGreenhouse searches) → Jobs, never Applications; they get Match Scores and compete for Daily Picks. */
export async function syncJobs(db: Db, userId: string, b: z.input<typeof JobsBody>, opts: { score?: boolean } = {}) {
  let added = 0;
  for (const j of b.items) {
    const { created } = await upsertJob(db, userId, {
      companyName: j.companyName, title: j.title, location: j.location ?? null, url: j.url ?? null, source: b.source ?? "linkedin",
      externalId: j.externalId ?? null, postedAt: isoDate(j.postedAt), closed: j.closed, workplace: j.workplace ?? null,
    });
    if (created) added++;
  }
  // New Jobs get a Match Score (and a Hot Match Alert) now rather than at the next scheduled run.
  const hot = added && opts.score ? (await scoreAndAlert(db, userId)).alerted : 0;
  return { added, hot };
}

export const JobDetailBody = z.object({
  companyName: z.string().min(1).max(120), title: z.string().min(1).max(200), location: z.string().nullish(), url: z.string().nullish(),
  externalId: z.string().nullish(), postedAt: z.string().nullish(), applicants: z.number().int().nonnegative().nullish(),
  workplace: z.string().max(20).nullish(), description: z.string().max(30000).nullish(), closed: z.boolean(),
});

/** A LinkedIn job page the User opened: full requirements, applicant count, and whether it still accepts applications. */
export async function syncJobDetail(db: Db, userId: string, b: z.infer<typeof JobDetailBody>) {
  const { job, created } = await upsertJob(db, userId, {
    companyName: b.companyName, title: b.title, location: b.location ?? null, url: b.url ?? null, source: "linkedin",
    externalId: b.externalId ?? null, postedAt: isoDate(b.postedAt), applicants: b.applicants ?? null,
    workplace: b.workplace ?? null, description: b.description ?? null, closed: b.closed,
  });
  return { jobId: job.id, created, closed: b.closed };
}

/**
 * LinkedIn Jobs we only know from a list card (no posting date or description), newest first.
 * The extension opens a few of these pages a day, slowly, so cards can show "Posted X" and scores see the requirements.
 */
export async function jobsMissingDetails(db: Db, userId: string, limit = 40) {
  const { jobs, jobSources, applications } = schema;
  const applied = db.select({ id: applications.jobId }).from(applications).where(eq(applications.userId, userId));
  const rows = await db
    .select({ externalId: jobSources.externalId })
    .from(jobs).innerJoin(jobSources, eq(jobSources.jobId, jobs.id))
    .where(and(
      eq(jobs.userId, userId), isNull(jobs.closedAt), isNull(jobs.dismissedAt), notInArray(jobs.id, applied),
      eq(jobSources.source, "linkedin"), isNotNull(jobSources.externalId),
      or(isNull(jobs.postedAt), isNull(jobs.description)),
      gte(jobs.firstSeenAt, new Date(Date.now() - 30 * 86400_000)),
    ))
    .orderBy(desc(jobs.firstSeenAt)).limit(limit);
  return { items: rows.filter((r) => /^\d+$/.test(r.externalId ?? "")).map((r) => ({ externalId: r.externalId!, url: `https://www.linkedin.com/jobs/view/${r.externalId}/` })) };
}

export const ConnectionsBody = z.object({
  items: z.array(z.object({ name: z.string().min(1), title: z.string().nullish(), company: z.string().nullish(), linkedinUrl: z.string().nullish() })).max(5000),
});

/** LinkedIn connections → Contacts by Company (powers "You know N people here"). */
export async function syncConnections(db: Db, userId: string, b: z.infer<typeof ConnectionsBody>) {
  let added = 0;
  for (const p of b.items) {
    if (!p.company) continue;
    const company = await findOrCreateCompany(db, userId, p.company);
    const exists = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(
      eq(schema.contacts.userId, userId), eq(schema.contacts.kind, "connection"), eq(schema.contacts.companyId, company.id), eq(schema.contacts.name, p.name),
    ));
    if (exists.length) continue;
    await db.insert(schema.contacts).values({ userId, companyId: company.id, kind: "connection", name: p.name, title: p.title ?? null, linkedinUrl: p.linkedinUrl ?? null });
    added++;
  }
  return { added };
}

export const ApplyKitBody = z.object({
  companyName: z.string().min(1).max(120), title: z.string().min(1).max(200), url: z.string().nullish(),
  description: z.string().max(30000).nullish(), source: z.enum(["linkedin", ...BOARDS, "extension"]).default("extension"),
  externalId: z.string().nullish(),
});

/**
 * The User clicked "Fill" on an application form: make sure the Job is on the dashboard, then return their contact
 * details and this Job's Apply Kit. The extension types them in; the User reviews and submits (ADR 0001).
 */
export async function applyKitForPage(db: Db, userId: string, b: z.infer<typeof ApplyKitBody>) {
  const { job } = await upsertJob(db, userId, { ...b, description: b.description ?? null, url: b.url ?? null });
  const applicant = await applicantFor(db, userId);
  let kit = null, kitError: string | null = null;
  try { kit = await getApplyKit(db, userId, job.id); } catch (e) { kitError = e instanceof Error ? e.message : "Apply Kit unavailable"; }
  return { jobId: job.id, applicant, kit, kitError };
}

/**
 * Job-search pages the extension reads every few hours: the User's own saved URLs, or, if none,
 * LinkedIn searches for their target titles posted in the last 24h, newest first.
 */
export async function searchPages(db: Db, userId: string) {
  const p = await getProfile(db, userId);
  if (!p) return { urls: [] as string[] };
  if (p.searchUrls.length) return { urls: p.searchUrls.slice(0, 8) };
  const where = p.locations[0] || "Israel";
  const urls = p.targetTitles.slice(0, 4).map((t) =>
    `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(t)}&location=${encodeURIComponent(where)}&f_TPR=r86400&sortBy=DD`);
  return { urls };
}
