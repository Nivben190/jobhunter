import { and, desc, eq, gte, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { schema } from "@/db";
import { aiConfigured, aiJson, AiUnavailable, type JsonSchema } from "./ai";

const { jobs, companies, applications, searchProfiles, contacts } = schema;

export const PICKS_COUNT = 10;
export const PICKS_MIN_SCORE = 60;
export const HOT_JOB_SCORE = 90;
const BATCH = 8;

export async function getProfile(db: Db, userId: string) {
  const [p] = await db.select().from(searchProfiles).where(eq(searchProfiles.userId, userId));
  return p ?? null;
}

const ScoreList = z.object({ scores: z.array(z.object({ id: z.string(), score: z.number().int().min(0).max(100), reason: z.string() })) });
const SCORE_SCHEMA: JsonSchema = {
  type: "OBJECT",
  properties: {
    scores: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { id: { type: "STRING" }, score: { type: "INTEGER" }, reason: { type: "STRING", description: "One sentence: strongest fit and the biggest gap" } },
        required: ["id", "score", "reason"],
      },
    },
  },
  required: ["scores"],
};

const SYSTEM = `You score how well job openings fit ONE candidate. Return a 0-100 Match Score per job and one concise sentence.
Scoring: 90+ near-perfect (title, seniority, stack, location all fit); 70-89 strong; 50-69 partial; <50 weak.
A deal-breaker hit caps the score at 20. Missing must-haves lower the score. Location mismatch (and not remote when remote is required) lowers it strongly.
Be honest about gaps. The reason must name the strongest fit and the biggest gap, e.g. "Strong C#/backend match; asks for Go, which you don't list."`;

function profileText(p: NonNullable<Awaited<ReturnType<typeof getProfile>>>) {
  return [
    `Target titles: ${p.targetTitles.join(", ") || "any"}`,
    `Locations: ${p.locations.join(", ") || "any"}${p.remoteOk ? " (remote OK)" : ""}`,
    `Seniority: ${p.seniority || "unspecified"}`,
    `Must-haves: ${p.mustHaves.join(", ") || "none"}`,
    `Deal-breakers: ${p.dealBreakers.join(", ") || "none"}`,
    `CV:\n${(p.cvText ?? "").slice(0, 6000)}`,
  ].join("\n");
}

/** Score unscored (or stale) Jobs, newest first. Returns ids that crossed the hot-job threshold. */
export async function scorePendingJobs(db: Db, userId: string, maxBatches = 3, deadline = Infinity): Promise<{ scored: number; hot: string[] }> {
  const profile = await getProfile(db, userId);
  if (!profile || !aiConfigured() || (!profile.cvText && !profile.targetTitles.length)) return { scored: 0, hot: [] };
  const applied = db.select({ id: applications.jobId }).from(applications).where(eq(applications.userId, userId));
  let scored = 0;
  const hot: string[] = [];
  for (let b = 0; b < maxBatches && Date.now() < deadline; b++) {
    const pending = await db
      .select({ id: jobs.id, title: jobs.title, location: jobs.location, description: jobs.description, company: companies.name })
      .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId))
      .where(and(
        eq(jobs.userId, userId), isNull(jobs.dismissedAt), isNull(jobs.closedAt), notInArray(jobs.id, applied),
        gte(jobs.firstSeenAt, new Date(Date.now() - 14 * 86400_000)),
        or(isNull(jobs.matchProfileVersion), sql`${jobs.matchProfileVersion} <> ${profile.version}`),
      ))
      .orderBy(desc(jobs.firstSeenAt)).limit(BATCH);
    if (!pending.length) break;
    const prompt = `CANDIDATE\n${profileText(profile)}\n\nJOBS\n${pending.map((j) =>
      `[id=${j.id}] ${j.title} — ${j.company}${j.location ? ` — ${j.location}` : ""}\n${(j.description ?? "(no description)").slice(0, 1500)}`).join("\n\n")}`;
    let result: z.infer<typeof ScoreList>;
    try {
      result = await aiJson({ system: SYSTEM, prompt, schema: SCORE_SCHEMA }, (v) => ScoreList.parse(v));
    } catch (e) {
      if (e instanceof AiUnavailable) break;
      throw e;
    }
    for (const s of result.scores) {
      if (!pending.some((p) => p.id === s.id)) continue;
      await db.update(jobs).set({ matchScore: s.score, matchReason: s.reason, matchProfileVersion: profile.version }).where(eq(jobs.id, s.id));
      scored++;
      if (s.score >= HOT_JOB_SCORE) hot.push(s.id);
    }
    // Anything the model skipped gets marked so we don't loop on it.
    for (const p of pending) if (!result.scores.some((s) => s.id === p.id)) {
      await db.update(jobs).set({ matchProfileVersion: profile.version }).where(eq(jobs.id, p.id));
    }
  }
  return { scored, hot };
}

/** Daily Picks: top unapplied, undismissed Jobs from the last 48h scoring ≥ 60. */
export async function dailyPicks(db: Db, userId: string, limit = PICKS_COUNT) {
  const applied = db.select({ id: applications.jobId }).from(applications).where(eq(applications.userId, userId));
  const rows = await db
    .select({
      id: jobs.id, title: jobs.title, location: jobs.location, url: jobs.url, score: jobs.matchScore, reason: jobs.matchReason,
      firstSeenAt: jobs.firstSeenAt, savedAt: jobs.savedAt, companyId: companies.id, company: companies.name,
      postedAt: jobs.postedAt, applicants: jobs.applicants, workplace: jobs.workplace,
    })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId))
    .where(and(
      eq(jobs.userId, userId), isNull(jobs.dismissedAt), isNull(jobs.closedAt), notInArray(jobs.id, applied),
      gte(jobs.firstSeenAt, new Date(Date.now() - 48 * 3600_000)), gte(jobs.matchScore, PICKS_MIN_SCORE),
    ))
    .orderBy(desc(jobs.matchScore), desc(jobs.firstSeenAt)).limit(limit);
  return annotateJobs(db, userId, rows);
}

/** Adds "rejected you within 90 days" and "you know N people here" to job rows. */
export async function annotateJobs<T extends { companyId: string }>(db: Db, userId: string, rows: T[]) {
  const companyIds = [...new Set(rows.map((r) => r.companyId))];
  if (!companyIds.length) return rows.map((r) => ({ ...r, recentlyRejected: false, contactCount: 0 }));
  const rejected = await db.select({ companyId: applications.companyId }).from(applications).where(and(
    eq(applications.userId, userId), eq(applications.stage, "rejected"), inArray(applications.companyId, companyIds),
    gte(applications.updatedAt, new Date(Date.now() - 90 * 86400_000)),
  ));
  const people = await db.select({ companyId: contacts.companyId }).from(contacts).where(and(
    eq(contacts.userId, userId), eq(contacts.kind, "connection"), inArray(contacts.companyId, companyIds),
  ));
  return rows.map((r) => ({
    ...r,
    recentlyRejected: rejected.some((x) => x.companyId === r.companyId),
    contactCount: people.filter((p) => p.companyId === r.companyId).length,
  }));
}
