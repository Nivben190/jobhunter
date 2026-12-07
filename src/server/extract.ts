import { z } from "zod";
import { SIGNAL_KINDS } from "@/db/schema";
import { aiJson, type JsonSchema } from "./ai";

/** AI reading of one Job Email into Signals and Recommendations (no per-company templates). */

export const Extraction = z.object({
  isJobRelated: z.boolean(),
  signals: z.array(z.object({
    kind: z.enum(SIGNAL_KINDS),
    companyName: z.string().min(1),
    roleTitle: z.string().nullable().transform((s) => (s && s.trim() ? s.trim() : null)),
    summary: z.string(),
    jobUrl: z.string().nullable().optional(),
    location: z.string().nullable().optional(),
    contactName: z.string().nullable().optional(),
    interviewAt: z.string().nullable().optional(),
  })),
  recommendations: z.array(z.object({
    companyName: z.string().min(1),
    title: z.string().min(1),
    location: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
  })),
});
export type Extraction = z.infer<typeof Extraction>;

const nullableString = (description?: string): JsonSchema => ({ type: "STRING", nullable: true, ...(description ? { description } : {}) });

const SCHEMA: JsonSchema = {
  type: "OBJECT",
  properties: {
    isJobRelated: { type: "BOOLEAN", description: "true only if this email is about the recipient's own job search" },
    signals: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING", enum: [...SIGNAL_KINDS] },
          companyName: { type: "STRING", description: "The hiring employer, never the job board (not 'LinkedIn', not 'Greenhouse')" },
          roleTitle: nullableString("Exact role title if the email names it, else null"),
          summary: { type: "STRING", description: "One short sentence, in English, of what happened" },
          jobUrl: nullableString(),
          location: nullableString(),
          contactName: nullableString("Recruiter / sender person name if present"),
          interviewAt: nullableString("ISO 8601 datetime if an interview time is stated"),
        },
        required: ["kind", "companyName", "roleTitle", "summary"],
      },
    },
    recommendations: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          companyName: { type: "STRING" },
          title: { type: "STRING" },
          location: nullableString(),
          url: nullableString(),
        },
        required: ["companyName", "title"],
      },
    },
  },
  required: ["isJobRelated", "signals", "recommendations"],
};

const SYSTEM = `You read emails for a job seeker and extract structured facts about THEIR OWN job search.
Emails may be in English or Hebrew. Output English summaries.

Signal kinds:
- applied: confirms the recipient submitted an application ("Thank you for applying", "Your application was sent to X").
- viewed: the employer viewed the application (e.g. LinkedIn "Your application was viewed").
- interview: invitation to interview / schedule a call / home assignment / any next-step meeting.
- offer: a job offer.
- rejected: the employer is not moving forward.
- recruiter_outreach: a recruiter or company contacts the recipient about a role they did NOT apply to.
- other: anything else job-related about a specific company (e.g. an assessment link, a status update without a decision).

Rules:
- companyName is the hiring employer. For LinkedIn/Greenhouse/Lever/Comeet emails, use the employer named in the email.
- One email can contain several signals (e.g. a digest). A job alert or "similar jobs"/"jobs you may be interested in" section is NOT a signal: put each listed job in recommendations.
- Do not invent roles: roleTitle is null unless the email states it.
- Newsletters, marketing, social notifications and anything not about the recipient's applications or job leads => isJobRelated=false with empty arrays.`;

export type EmailForExtraction = { from: string; subject: string; receivedAt: Date; body: string };

export function extractionPrompt(e: EmailForExtraction): string {
  const body = e.body.length > 12000 ? `${e.body.slice(0, 12000)}\n[truncated]` : e.body;
  return `From: ${e.from}\nDate: ${e.receivedAt.toISOString()}\nSubject: ${e.subject}\n\n${body}`;
}

export function extractFromEmail(e: EmailForExtraction): Promise<Extraction> {
  // Flash-Lite: accurate enough for extraction and has the higher free-tier rate limit.
  return aiJson({ system: SYSTEM, prompt: extractionPrompt(e), schema: SCHEMA, fast: true }, (v) => Extraction.parse(v));
}
