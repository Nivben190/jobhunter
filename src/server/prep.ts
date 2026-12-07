import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import { ai } from "./ai";
import { createCalendarEvent } from "./gmail";
import { getProfile } from "./scoring";

/** Interviews (rounds) + Prep Sheets + Google Calendar. */

export const INTERVIEW_KIND_LABEL = { hr: "HR screen", technical: "Technical", home_assignment: "Home assignment", manager: "Hiring manager", final: "Final", other: "Interview" } as const;

async function context(db: Db, userId: string, applicationId: string) {
  const [row] = await db.select({ app: schema.applications, job: schema.jobs, company: schema.companies })
    .from(schema.applications).innerJoin(schema.jobs, eq(schema.jobs.id, schema.applications.jobId)).innerJoin(schema.companies, eq(schema.companies.id, schema.applications.companyId))
    .where(and(eq(schema.applications.id, applicationId), eq(schema.applications.userId, userId)));
  if (!row) throw new Error("Application not found");
  return row;
}

export async function scheduleInterview(db: Db, userId: string, applicationId: string, i: { kind: typeof schema.interviews.$inferInsert.kind; scheduledAt: Date | null; addToCalendar: boolean }) {
  const { job, company, app } = await context(db, userId, applicationId);
  let calendarEventId: string | null = null;
  if (i.addToCalendar && i.scheduledAt) {
    calendarEventId = await createCalendarEvent(db, userId, {
      summary: `${INTERVIEW_KIND_LABEL[i.kind ?? "other"]} — ${company.name} (${job.title})`,
      description: `${job.url ?? ""}\n\nPrep Sheet: ${process.env.APP_URL ?? ""}/applications?open=${applicationId}`, start: i.scheduledAt, minutes: 60,
    }).catch((e) => { console.error("[calendar]", e); return null; });
  }
  await db.insert(schema.interviews).values({ userId, applicationId, kind: i.kind, scheduledAt: i.scheduledAt, calendarEventId });
  if (app.stage === "applied" || app.stage === "viewed" || app.stage === "ghosted") {
    await db.update(schema.applications).set({ stage: "interviewing", stageBeforeGhosted: null, lastSignalAt: new Date(), updatedAt: new Date() }).where(eq(schema.applications.id, applicationId));
  }
}

export async function generatePrepSheet(db: Db, userId: string, interviewId: string) {
  const [iv] = await db.select().from(schema.interviews).where(and(eq(schema.interviews.id, interviewId), eq(schema.interviews.userId, userId)));
  if (!iv) throw new Error("Interview not found");
  const { job, company } = await context(db, userId, iv.applicationId);
  const profile = await getProfile(db, userId);
  const emails = await db.select({ subject: schema.jobEmails.subject, body: schema.jobEmails.body }).from(schema.signals)
    .innerJoin(schema.jobEmails, eq(schema.jobEmails.id, schema.signals.jobEmailId))
    .where(eq(schema.signals.applicationId, iv.applicationId)).orderBy(desc(schema.jobEmails.receivedAt)).limit(3);

  const text = await ai({
    system: `You prepare a candidate for a job interview. Write concise Markdown with these sections:
## Company brief (what they do, product, likely stage/size — say "unknown" rather than guess)
## What this role needs (bullets from the job description)
## Your matching experience (map each requirement to concrete CV items; flag gaps honestly)
## Likely questions (8-10, mix of technical and behavioural, specific to this role)
## Questions to ask them (4-5)
## Before the call (3 short reminders)
Never invent facts about the candidate.`,
    prompt: `INTERVIEW: ${INTERVIEW_KIND_LABEL[iv.kind]} for ${job.title} at ${company.name}
JOB DESCRIPTION:\n${(job.description ?? "(not available)").slice(0, 6000)}
RECENT EMAILS:\n${emails.map((e) => `${e.subject}\n${(e.body ?? "").slice(0, 1200)}`).join("\n---\n") || "(none)"}
CANDIDATE CV:\n${(profile?.cvText ?? "(no CV uploaded)").slice(0, 6000)}`,
  });
  await db.update(schema.interviews).set({ prepSheet: text }).where(eq(schema.interviews.id, iv.id));
}
