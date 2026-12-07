import { emailDomain, registrableDomain } from "./normalize";

/**
 * Rules-only first pass (no AI): decides whether an email may be job-related.
 * Emails that fail are never stored and never sent to the AI (ADR 0002).
 */

const ATS_DOMAINS = [
  "greenhouse.io", "greenhouse-mail.io", "lever.co", "ashbyhq.com", "comeet.co", "comeet.com", "myworkday.com", "workday.com",
  "smartrecruiters.com", "icims.com", "bamboohr.com", "teamtailor.com", "recruitee.com", "breezy.hr", "jobvite.com",
  "workable.com", "hibob.com", "successfactors.com", "taleo.net", "pinpointhq.com", "rippling.com", "gem.com",
];

const LINKEDIN_JOB_SENDERS = /^(jobs-noreply|jobalerts-noreply|jobs-listings|messages-noreply|inmail-hit-reply|hit-reply|job-apply)/;

const JOB_PHRASES = [
  // English
  "your application", "application was", "application to", "thank you for applying", "thanks for applying", "for applying",
  "application received", "applied to", "your candidacy", "interview", "phone screen", "home assignment", "take-home",
  "next steps", "moving forward", "move forward", "not to proceed", "other candidates", "position", "the role", "job alert",
  "new jobs", "jobs for you", "recruiter", "talent acquisition", "hiring team", "offer letter", "job offer", "opportunity at",
  "viewed your application", "your resume", "your cv", "assessment", "thank you for your interest", "your interest in",
  " role at ", " role\"", "lead role", "engineer role", "developer role",
  // Hebrew
  "מועמדות", "משרה", "משרת", "ראיון", "ריאיון", "גיוס", "קורות חיים", "קו\"ח", "הצעת עבודה", "תודה על פנייתך", "שלב הבא", "מגייס", "מגייסת",
];

export type PrefilterInput = { from: string; subject: string; snippet?: string };
export type PrefilterResult = { pass: boolean; reason: string };

export function prefilter(email: PrefilterInput, knownCompanyDomains: string[] = []): PrefilterResult {
  const address = (email.from.match(/<([^>]+)>/)?.[1] ?? email.from).trim().toLowerCase();
  const domain = registrableDomain(emailDomain(address));
  const local = address.split("@")[0] ?? "";

  if (domain === "linkedin.com") {
    if (LINKEDIN_JOB_SENDERS.test(local)) return { pass: true, reason: "LinkedIn jobs/messages sender" };
    // notifications-noreply etc. only when the text is about jobs
    return hasPhrase(email) ? { pass: true, reason: "LinkedIn email about jobs" } : { pass: false, reason: "LinkedIn non-job email" };
  }
  if (ATS_DOMAINS.some((d) => domain === d)) return { pass: true, reason: "Applicant tracking system sender" };
  if (domain && knownCompanyDomains.map(registrableDomain).includes(domain)) return { pass: true, reason: "Sender is a Company you track" };
  if (hasPhrase(email)) return { pass: true, reason: "Recruiting wording" };
  return { pass: false, reason: "No job indicators" };
}

function hasPhrase(email: PrefilterInput): boolean {
  const text = `${email.subject} ${email.snippet ?? ""}`.toLowerCase();
  return JOB_PHRASES.some((p) => text.includes(p));
}

/** Gmail search query used for the Backfill, so we only list plausible messages at all. */
export const GMAIL_BACKFILL_QUERY =
  "(from:linkedin.com OR from:greenhouse.io OR from:lever.co OR from:ashbyhq.com OR from:comeet.co OR from:myworkday.com OR from:smartrecruiters.com " +
  'OR subject:application OR subject:applying OR subject:interview OR subject:position OR subject:candidacy OR subject:"thank you for" ' +
  "OR subject:מועמדות OR subject:משרה OR subject:ראיון) -in:chats";
