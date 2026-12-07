import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import { emailDomain, registrableDomain } from "@/domain/normalize";
import { prefilter } from "@/domain/prefilter";
import { extractFromEmail } from "./extract";
import { recordSignal, upsertJob } from "./tracking";

export type RawEmail = {
  gmailMessageId: string;
  threadId?: string | null;
  from: string; // "Name <addr@x>" or "addr@x"
  subject: string;
  snippet?: string | null;
  body: string;
  receivedAt: Date;
};

export type IngestResult = "duplicate" | "filtered" | "not_job" | "stored";

export function parseFrom(from: string): { name: string | null; address: string } {
  const m = from.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim() || null, address: m[2].trim().toLowerCase() } : { name: null, address: from.trim().toLowerCase() };
}

/** One email through the whole intake: rules pre-filter → AI reader → Job Email + Signals + Recommendations. */
export async function ingestEmail(db: Db, userId: string, email: RawEmail): Promise<IngestResult> {
  const [dupe] = await db.select({ id: schema.jobEmails.id }).from(schema.jobEmails)
    .where(and(eq(schema.jobEmails.userId, userId), eq(schema.jobEmails.gmailMessageId, email.gmailMessageId)));
  if (dupe) return "duplicate";

  const knownDomains = (await db.select({ domains: schema.companies.domains }).from(schema.companies).where(eq(schema.companies.userId, userId))).flatMap((c) => c.domains);
  if (!prefilter({ from: email.from, subject: email.subject, snippet: email.snippet ?? email.body.slice(0, 300) }, knownDomains).pass) return "filtered";

  const { name, address } = parseFrom(email.from);
  const extraction = await extractFromEmail({ from: email.from, subject: email.subject, receivedAt: email.receivedAt, body: email.body });
  if (!extraction.isJobRelated) return "not_job";

  const [stored] = await db.insert(schema.jobEmails).values({
    userId, gmailMessageId: email.gmailMessageId, threadId: email.threadId ?? null, fromAddress: address, fromName: name,
    subject: email.subject, snippet: email.snippet ?? email.body.slice(0, 200), body: email.body, receivedAt: email.receivedAt,
  }).onConflictDoNothing().returning();
  if (!stored) return "duplicate";

  const source = registrableDomain(emailDomain(address)) === "linkedin.com" ? "linkedin" : "email";
  for (const s of extraction.signals) {
    await recordSignal(db, userId, {
      kind: s.kind, companyName: s.companyName, roleTitle: s.roleTitle, summary: s.summary, source,
      occurredAt: email.receivedAt, fromAddress: address, jobEmailId: stored.id, jobUrl: s.jobUrl ?? null, location: s.location ?? null,
    });
    if (s.kind === "interview" && s.interviewAt) await maybeRecordInterview(db, userId, stored.id, s.interviewAt);
  }
  for (const r of extraction.recommendations) {
    await upsertJob(db, userId, { companyName: r.companyName, title: r.title, location: r.location ?? null, url: r.url ?? null, source });
  }
  await db.update(schema.jobEmails).set({ processedAt: new Date() }).where(eq(schema.jobEmails.id, stored.id));
  return "stored";
}

async function maybeRecordInterview(db: Db, userId: string, jobEmailId: string, iso: string) {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return;
  const [sig] = await db.select().from(schema.signals).where(and(eq(schema.signals.jobEmailId, jobEmailId), eq(schema.signals.kind, "interview")));
  if (!sig?.applicationId) return;
  await db.insert(schema.interviews).values({ userId, applicationId: sig.applicationId, scheduledAt: when, kind: "other" });
}
