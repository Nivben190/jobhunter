import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import type { SignalKind, Source, Stage, UndoPayload } from "@/db/schema";
import { matchSignal } from "@/domain/matching";
import { emailDomain, isSharedSender, jobDedupeKey, normalizeCompany, registrableDomain } from "@/domain/normalize";
import { applySignal, setStageByUser, STAGE_LABEL } from "@/domain/stages";
import { detectWorkplace } from "@/domain/skills";
import { notify } from "./alerts";

const { companies, jobs, jobSources, applications, activity, signals } = schema;

// ---------- Companies ----------

export async function findOrCreateCompany(db: Db, userId: string, name: string, domain?: string | null) {
  const normalizedName = normalizeCompany(name) || name.trim().toLowerCase();
  const d = domain ? registrableDomain(domain) : null;
  const useDomain = d && !isSharedSender(d) ? d : null;

  let [c] = await db.select().from(companies).where(and(eq(companies.userId, userId), eq(companies.normalizedName, normalizedName)));
  if (!c) {
    await db.insert(companies).values({ userId, name: name.trim(), normalizedName, domains: useDomain ? [useDomain] : [] }).onConflictDoNothing();
    [c] = await db.select().from(companies).where(and(eq(companies.userId, userId), eq(companies.normalizedName, normalizedName)));
  } else if (useDomain && !c.domains.includes(useDomain)) {
    [c] = await db.update(companies).set({ domains: [...c.domains, useDomain] }).where(eq(companies.id, c.id)).returning();
  }
  return c;
}

// ---------- Jobs (one Job across Sources) ----------

export type JobInput = {
  companyName: string;
  companyDomain?: string | null;
  title: string;
  location?: string | null;
  url?: string | null;
  description?: string | null;
  postedAt?: Date | null;
  source: Source;
  externalId?: string | null;
  /** Latest applicant count seen on the job page */
  applicants?: number | null;
  workplace?: string | null;
  /** true = no longer accepting applications; false = seen open (reopens); undefined = unknown */
  closed?: boolean;
};

export async function upsertJob(db: Db, userId: string, input: JobInput) {
  const company = await findOrCreateCompany(db, userId, input.companyName, input.companyDomain);
  const dedupeKey = jobDedupeKey(company.name, input.title);
  let [job] = await db.select().from(jobs).where(and(eq(jobs.userId, userId), eq(jobs.dedupeKey, dedupeKey)));
  let created = false;
  const workplace = input.workplace ?? detectWorkplace(input.location);
  if (!job) {
    const inserted = await db.insert(jobs).values({
      userId, companyId: company.id, title: input.title.trim(), location: input.location ?? null, url: input.url ?? null,
      description: input.description ?? null, postedAt: input.postedAt ?? null, dedupeKey,
      applicants: input.applicants ?? null, workplace, closedAt: input.closed ? new Date() : null,
    }).onConflictDoNothing().returning();
    created = inserted.length > 0;
    [job] = created ? inserted : await db.select().from(jobs).where(and(eq(jobs.userId, userId), eq(jobs.dedupeKey, dedupeKey)));
  } else {
    // Fill gaps from the richer Source; never overwrite what we already know.
    const patch: Partial<typeof jobs.$inferInsert> = {};
    if (!job.url && input.url) patch.url = input.url;
    if (!job.location && input.location) patch.location = input.location;
    if ((!job.description || job.description.length < (input.description?.length ?? 0)) && input.description) {
      patch.description = input.description;
      patch.matchProfileVersion = null; // re-score with the fuller description
    }
    if (!job.postedAt && input.postedAt) patch.postedAt = input.postedAt;
    if (!job.workplace && workplace) patch.workplace = workplace;
    // Live facts: always take the latest reading.
    if (input.applicants != null && input.applicants !== job.applicants) patch.applicants = input.applicants;
    if (input.closed === true && !job.closedAt) patch.closedAt = new Date();
    if (input.closed === false && job.closedAt) patch.closedAt = null;
    if (Object.keys(patch).length) [job] = await db.update(jobs).set(patch).where(eq(jobs.id, job.id)).returning();
  }
  await db.insert(jobSources).values({ jobId: job.id, source: input.source, externalId: input.externalId ?? null, url: input.url ?? null }).onConflictDoNothing();
  return { job, company, created };
}

// ---------- Applications ----------

export async function createApplication(
  db: Db, userId: string, jobId: string,
  opts: { source: Source; appliedAt?: Date; auto: boolean; reason?: string },
) {
  const [existing] = await db.select().from(applications).where(eq(applications.jobId, jobId));
  if (existing) return { application: existing, created: false };
  const [job] = await db.select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.userId, userId)));
  if (!job) throw new Error("Job not found");
  const now = new Date();
  const [application] = await db.insert(applications).values({
    userId, jobId, companyId: job.companyId, source: opts.source, stage: "applied",
    appliedAt: opts.appliedAt ?? now, lastSignalAt: opts.appliedAt ?? now,
  }).onConflictDoNothing().returning();
  if (!application) return { application: (await db.select().from(applications).where(eq(applications.jobId, jobId)))[0], created: false };
  if (job.savedAt) await db.update(jobs).set({ savedAt: null }).where(eq(jobs.id, jobId));
  if (opts.auto) {
    const [company] = await db.select().from(companies).where(eq(companies.id, job.companyId));
    await logActivity(db, userId, application.id, "application_created",
      `Added ${company.name} · ${job.title}${opts.reason ? ` from ${opts.reason}` : ""}`,
      { type: "delete_application", applicationId: application.id });
  }
  return { application, created: true };
}

async function logActivity(db: Db, userId: string, applicationId: string | null, kind: typeof activity.$inferInsert.kind, description: string, undo: UndoPayload) {
  await db.insert(activity).values({ userId, applicationId, kind, description, undo });
}

async function appLabel(db: Db, applicationId: string) {
  const [row] = await db
    .select({ company: companies.name, title: jobs.title })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(eq(applications.id, applicationId));
  return row ? `${row.company} · ${row.title}` : "Application";
}

/** Stage change made by the User (any Stage allowed; not logged as automatic Activity). */
export async function setStage(db: Db, userId: string, applicationId: string, to: Stage) {
  const [app] = await db.select().from(applications).where(and(eq(applications.id, applicationId), eq(applications.userId, userId)));
  if (!app) throw new Error("Application not found");
  const next = setStageByUser(app.stage, to);
  await db.update(applications).set({ ...next, updatedAt: new Date() }).where(eq(applications.id, app.id));
  if (to === "hired") await db.update(schema.users).set({ huntPaused: true }).where(eq(schema.users.id, userId));
}

/** Automatic Stage change (from a Signal or the Ghosted timer) — always visible and undoable in Activity. */
export async function autoChangeStage(db: Db, userId: string, applicationId: string, to: Stage, stageBeforeGhosted: Stage | null, why: string) {
  const [app] = await db.select().from(applications).where(eq(applications.id, applicationId));
  if (!app || app.stage === to) return;
  await db.update(applications).set({ stage: to, stageBeforeGhosted, updatedAt: new Date() }).where(eq(applications.id, app.id));
  await logActivity(db, userId, app.id, "stage_changed", `${await appLabel(db, app.id)}: ${STAGE_LABEL[app.stage]} → ${STAGE_LABEL[to]} (${why})`,
    { type: "restore_stage", applicationId: app.id, stage: app.stage, stageBeforeGhosted: app.stageBeforeGhosted });
}

export async function undoActivity(db: Db, userId: string, activityId: string) {
  const [a] = await db.select().from(activity).where(and(eq(activity.id, activityId), eq(activity.userId, userId), isNull(activity.undoneAt)));
  if (!a) return;
  const u = a.undo;
  if (u.type === "delete_application") {
    await db.delete(applications).where(and(eq(applications.id, u.applicationId), eq(applications.userId, userId)));
  } else if (u.type === "restore_stage") {
    await db.update(applications).set({ stage: u.stage, stageBeforeGhosted: u.stageBeforeGhosted, updatedAt: new Date() })
      .where(and(eq(applications.id, u.applicationId), eq(applications.userId, userId)));
  }
  await db.update(activity).set({ undoneAt: new Date() }).where(eq(activity.id, a.id));
}

// ---------- Signals ----------

export type SignalInput = {
  kind: SignalKind;
  companyName: string;
  roleTitle: string | null;
  summary: string;
  source: Source;
  occurredAt: Date;
  fromAddress?: string;
  jobEmailId?: string | null;
  jobUrl?: string | null;
  location?: string | null;
  /** Portal Signals (extension) may name the Job's external id */
  externalId?: string | null;
};

async function matchableApps(db: Db, userId: string) {
  return db
    .select({ id: applications.id, companyName: companies.name, companyDomains: companies.domains, jobTitle: jobs.title })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(eq(applications.userId, userId));
}

/** Turn one Signal into tracked state: attach, create, or queue for Needs Review. Returns the stored signal id. */
export async function recordSignal(db: Db, userId: string, s: SignalInput): Promise<string> {
  const decision = matchSignal({ kind: s.kind, companyName: s.companyName, roleTitle: s.roleTitle, fromAddress: s.fromAddress }, await matchableApps(db, userId));
  const base = {
    userId, kind: s.kind, companyName: s.companyName, roleTitle: s.roleTitle, summary: s.summary, source: s.source,
    occurredAt: s.occurredAt, jobEmailId: s.jobEmailId ?? null,
  };

  if (decision.type === "review") {
    const [row] = await db.insert(signals).values({ ...base, status: "needs_review", candidates: decision.candidates, reviewReason: decision.reason }).returning();
    return row.id;
  }

  let applicationId: string | null = null;
  if (decision.type === "match") applicationId = decision.applicationId;
  if (decision.type === "create") {
    const domain = s.fromAddress ? emailDomain(s.fromAddress) : null;
    const { job } = await upsertJob(db, userId, {
      companyName: s.companyName, companyDomain: domain, title: s.roleTitle!, url: s.jobUrl, location: s.location,
      source: s.source, externalId: s.externalId,
    });
    const { application } = await createApplication(db, userId, job.id, {
      source: s.source, appliedAt: s.occurredAt, auto: true, reason: s.source === "email" ? "email" : s.source,
    });
    applicationId = application.id;
  } else if (applicationId && s.fromAddress) {
    // learn the Company's own mail domain for future matching
    const [app] = await db.select().from(applications).where(eq(applications.id, applicationId));
    const [c] = await db.select().from(companies).where(eq(companies.id, app.companyId));
    await findOrCreateCompany(db, userId, c.name, emailDomain(s.fromAddress));
  }

  const [row] = await db.insert(signals).values({ ...base, status: "applied", applicationId }).returning();
  if (applicationId) await applySignalToApplication(db, userId, applicationId, row.id, s);
  await alertFor(db, userId, s, applicationId);
  return row.id;
}

async function applySignalToApplication(db: Db, userId: string, applicationId: string, signalId: string, s: SignalInput) {
  const [app] = await db.select().from(applications).where(eq(applications.id, applicationId));
  const outcome = applySignal({ stage: app.stage, stageBeforeGhosted: app.stageBeforeGhosted }, s.kind);
  const lastSignalAt = s.occurredAt > app.lastSignalAt ? s.occurredAt : app.lastSignalAt;
  await db.update(applications).set({ lastSignalAt }).where(eq(applications.id, app.id));
  if (outcome.type === "change") await autoChangeStage(db, userId, app.id, outcome.stage, null, s.summary || s.kind);
  if (outcome.type === "review") {
    await db.update(signals).set({ status: "needs_review", candidates: [app.id], reviewReason: outcome.reason, applicationId: null }).where(eq(signals.id, signalId));
  }
}

async function alertFor(db: Db, userId: string, s: SignalInput, applicationId: string | null) {
  const where = s.roleTitle ? `${s.companyName} · ${s.roleTitle}` : s.companyName;
  const url = applicationId ? `/applications?open=${applicationId}` : "/";
  if (s.kind === "interview") await notify(db, userId, { kind: "interview", title: `Interview: ${where}`, body: s.summary, url, at: s.occurredAt });
  else if (s.kind === "offer") await notify(db, userId, { kind: "offer", title: `Offer: ${where} 🎉`, body: s.summary, url, at: s.occurredAt });
  else if (s.kind === "recruiter_outreach") await notify(db, userId, { kind: "recruiter_outreach", title: `Recruiter: ${where}`, body: s.summary, url, at: s.occurredAt });
  else if (s.kind === "rejected" || s.kind === "viewed") await notify(db, userId, { kind: "stage_change", title: `${s.kind === "viewed" ? "Viewed" : "Rejected"}: ${where}`, body: s.summary, url, at: s.occurredAt });
}

/** The User's one-click Needs Review decision. */
export async function resolveReview(db: Db, userId: string, signalId: string, decision: { applicationId: string } | { create: true } | { dismiss: true }) {
  const [sig] = await db.select().from(signals).where(and(eq(signals.id, signalId), eq(signals.userId, userId), eq(signals.status, "needs_review")));
  if (!sig) return;
  if ("dismiss" in decision) {
    await db.update(signals).set({ status: "dismissed" }).where(eq(signals.id, sig.id));
    return;
  }
  let applicationId: string;
  if ("create" in decision) {
    const { job } = await upsertJob(db, userId, { companyName: sig.companyName, title: sig.roleTitle || `Role at ${sig.companyName}`, source: sig.source });
    applicationId = (await createApplication(db, userId, job.id, { source: sig.source, appliedAt: sig.occurredAt, auto: false })).application.id;
  } else {
    applicationId = decision.applicationId;
  }
  const [app] = await db.select().from(applications).where(and(eq(applications.id, applicationId), eq(applications.userId, userId)));
  if (!app) return;
  await db.update(signals).set({ status: "applied", applicationId, candidates: [], reviewReason: null }).where(eq(signals.id, sig.id));
  // The User chose explicitly, so even a "reopening" Signal is honoured.
  const outcome = applySignal({ stage: app.stage === "rejected" || app.stage === "withdrawn" || app.stage === "hired" ? "applied" : app.stage, stageBeforeGhosted: app.stageBeforeGhosted }, sig.kind);
  if (outcome.type === "change") await setStage(db, userId, app.id, outcome.stage);
  await db.update(applications).set({ lastSignalAt: sig.occurredAt > app.lastSignalAt ? sig.occurredAt : app.lastSignalAt }).where(eq(applications.id, app.id));
}

// ---------- Read models ----------

export async function listApplications(db: Db, userId: string) {
  return db
    .select({
      id: applications.id, stage: applications.stage, appliedAt: applications.appliedAt, lastSignalAt: applications.lastSignalAt,
      source: applications.source, salaryExpectation: applications.salaryExpectation,
      jobId: jobs.id, title: jobs.title, url: jobs.url, location: jobs.location,
      companyId: companies.id, company: companies.name,
    })
    .from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobId))
    .innerJoin(companies, eq(companies.id, applications.companyId))
    .where(eq(applications.userId, userId))
    .orderBy(desc(applications.lastSignalAt));
}
export type ApplicationRow = Awaited<ReturnType<typeof listApplications>>[number];

export async function needsReview(db: Db, userId: string) {
  const rows = await db.select().from(signals).where(and(eq(signals.userId, userId), eq(signals.status, "needs_review"))).orderBy(desc(signals.occurredAt));
  const ids = [...new Set(rows.flatMap((r) => r.candidates))];
  const apps = ids.length
    ? await db.select({ id: applications.id, title: jobs.title, company: companies.name, stage: applications.stage })
        .from(applications).innerJoin(jobs, eq(jobs.id, applications.jobId)).innerJoin(companies, eq(companies.id, applications.companyId))
        .where(and(eq(applications.userId, userId), inArray(applications.id, ids)))
    : [];
  return rows.map((r) => ({ ...r, candidateApps: apps.filter((a) => r.candidates.includes(a.id)) }));
}
