import type { SignalKind } from "@/db/schema";
import { emailDomain, isSharedSender, normalizeCompany, registrableDomain, titleSimilarity } from "./normalize";

export type MatchableApplication = {
  id: string;
  companyName: string;
  companyDomains: string[];
  jobTitle: string;
};

export type IncomingSignal = {
  kind: SignalKind;
  companyName: string;
  roleTitle: string | null;
  fromAddress?: string;
};

export type MatchDecision =
  | { type: "match"; applicationId: string }
  | { type: "create" }
  | { type: "review"; candidates: string[]; reason: string }
  | { type: "none" };

const TITLE_MATCH = 0.5;
const STAGE_KINDS: SignalKind[] = ["applied", "viewed", "interview", "offer", "rejected"];

/**
 * Attach a Signal to exactly one Application, create a new one, or ask the User.
 * Company first (name or the sender's own domain), then role. Never silently guesses.
 */
export function matchSignal(signal: IncomingSignal, apps: MatchableApplication[]): MatchDecision {
  const company = normalizeCompany(signal.companyName);
  const domain = signal.fromAddress ? registrableDomain(emailDomain(signal.fromAddress)) : "";
  const domainUseful = domain && !isSharedSender(domain);

  const candidates = apps.filter(
    (a) =>
      (company && normalizeCompany(a.companyName) === company) ||
      (domainUseful && a.companyDomains.map((d) => registrableDomain(d)).includes(domain)),
  );

  if (!STAGE_KINDS.includes(signal.kind)) {
    // recruiter outreach / other: attach only when unambiguous, otherwise just keep it as information
    if (candidates.length === 1) return { type: "match", applicationId: candidates[0].id };
    return { type: "none" };
  }

  if (candidates.length === 0) {
    if (signal.roleTitle) return { type: "create" };
    return { type: "review", candidates: [], reason: `"${signal.companyName}" email doesn't name a role and no Application exists` };
  }

  if (signal.roleTitle) {
    const scored = candidates
      .map((a) => ({ a, s: titleSimilarity(a.jobTitle, signal.roleTitle!) }))
      .sort((x, y) => y.s - x.s);
    const [best, second] = scored;
    if (best.s >= TITLE_MATCH && (!second || second.s < best.s)) return { type: "match", applicationId: best.a.id };
    if (best.s < TITLE_MATCH && signal.kind === "applied") return { type: "create" }; // a new role at a known Company
    if (best.s < TITLE_MATCH && candidates.length === 1 && signal.kind !== "applied") {
      return { type: "review", candidates: [candidates[0].id], reason: `Role "${signal.roleTitle}" doesn't match your ${candidates[0].companyName} Application` };
    }
    return { type: "review", candidates: scored.filter((x) => x.s === best.s || best.s < TITLE_MATCH).map((x) => x.a.id), reason: `Several ${signal.companyName} Applications could match "${signal.roleTitle}"` };
  }

  if (candidates.length === 1) return { type: "match", applicationId: candidates[0].id };
  return { type: "review", candidates: candidates.map((a) => a.id), reason: `${signal.companyName} email doesn't say which of your ${candidates.length} roles it's about` };
}
