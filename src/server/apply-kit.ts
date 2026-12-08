import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { schema } from "@/db";
import type { ApplicantInfo, ApplyKit } from "@/db/schema";
import { aiJson, type JsonSchema } from "./ai";
import { getProfile } from "./scoring";

/**
 * Apply Kit: everything needed to apply to one Job well, written once per Job and Search Profile version:
 * a short tailored cover letter, a two-line pitch, why-you-fit bullets, honest gaps, and answers to the
 * questions application forms usually ask. The User (or the extension's "Fill" button) pastes it; nothing is ever submitted for them.
 */

const KIT_SCHEMA: JsonSchema = {
  type: "OBJECT",
  properties: {
    coverLetter: { type: "STRING", description: "120-180 words, plain text, no placeholders, signed with the candidate's name" },
    pitch: { type: "STRING", description: "Two sentences the candidate can paste into a 'summary' or LinkedIn message" },
    fitBullets: { type: "ARRAY", items: { type: "STRING" }, description: "3-4 bullets mapping a job requirement to concrete CV evidence" },
    gaps: { type: "ARRAY", items: { type: "STRING" }, description: "0-3 requirements the CV doesn't show, each with a one-line way to address it" },
    answers: {
      type: "ARRAY",
      items: { type: "OBJECT", properties: { question: { type: "STRING" }, answer: { type: "STRING" } }, required: ["question", "answer"] },
    },
  },
  required: ["coverLetter", "pitch", "fitBullets", "gaps", "answers"],
};

const KitOut = z.object({
  coverLetter: z.string().min(20),
  pitch: z.string(),
  fitBullets: z.array(z.string()).max(6),
  gaps: z.array(z.string()).max(5),
  answers: z.array(z.object({ question: z.string(), answer: z.string() })).max(6),
});

const SYSTEM = `You help ONE candidate apply to ONE job. Write in the job description's language (English if unclear).
Use only facts from the candidate's CV — never invent employers, years, degrees or numbers. Be specific and concrete, not generic.
Answer these application questions (60-110 words each): "Why do you want to work at <company>?", "Why are you a good fit for this role?", "Tell us about yourself".
The cover letter: no "Dear Hiring Manager" filler, open with the strongest match, end with a one-line call to action.`;

export async function getApplyKit(db: Db, userId: string, jobId: string, opts: { refresh?: boolean } = {}): Promise<ApplyKit> {
  const [row] = await db.select({ job: schema.jobs, company: schema.companies.name }).from(schema.jobs)
    .innerJoin(schema.companies, eq(schema.companies.id, schema.jobs.companyId))
    .where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.userId, userId)));
  if (!row) throw new Error("Job not found");
  const profile = await getProfile(db, userId);
  const version = profile?.version ?? 0;
  if (!opts.refresh && row.job.applyKit && row.job.applyKit.profileVersion === version) return row.job.applyKit;
  if (!profile?.cvText) throw new Error("Add your CV in Settings → Search Profile first");
  const [user] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.id, userId));

  const out = await aiJson({
    system: SYSTEM,
    schema: KIT_SCHEMA,
    prompt: `JOB: ${row.job.title} at ${row.company}${row.job.location ? ` (${row.job.location})` : ""}
JOB DESCRIPTION:
${(row.job.description ?? "(not available — rely on the title and company)").slice(0, 7000)}

CANDIDATE: ${user?.name ?? ""}
Target titles: ${profile.targetTitles.join(", ") || "-"} · Seniority: ${profile.seniority ?? "-"}
CV:
${profile.cvText.slice(0, 7000)}`,
  }, (v) => KitOut.parse(v));

  const kit: ApplyKit = { ...out, profileVersion: version, createdAt: new Date().toISOString() };
  await db.update(schema.jobs).set({ applyKit: kit }).where(eq(schema.jobs.id, jobId));
  return kit;
}

/** What the extension types into an application form: the User's contact details (falling back to their account). */
export async function applicantFor(db: Db, userId: string): Promise<ApplicantInfo & { fullName: string }> {
  const [user] = await db.select({ name: schema.users.name, email: schema.users.email }).from(schema.users).where(eq(schema.users.id, userId));
  const profile = await getProfile(db, userId);
  const a = profile?.applicant ?? {};
  const [first, ...rest] = (user?.name ?? "").trim().split(/\s+/);
  const firstName = a.firstName || first || "";
  const lastName = a.lastName || rest.join(" ");
  return { ...a, firstName, lastName, email: a.email || user?.email || "", fullName: [firstName, lastName].filter(Boolean).join(" ") };
}
