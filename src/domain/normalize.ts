/** Name/title normalisation shared by Signal matching and Job duplicate merging. */

const COMPANY_NOISE = [
  "careers", "career", "jobs", "hiring team", "talent acquisition team", "talent acquisition", "recruiting", "recruitment",
  "ltd", "ltd.", "limited", "inc", "inc.", "llc", "corp", "corporation", "co.", "gmbh", "plc", "technologies", "group",
  "בע\"מ", "בעמ", "israel",
];

export function normalizeCompany(name: string): string {
  let s = ` ${name.toLowerCase().replace(/[|·•,]/g, " ")} `;
  for (const w of COMPANY_NOISE) s = s.split(` ${w} `).join(" ");
  return s.replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

const TITLE_SYNONYMS: Record<string, string> = {
  sr: "senior", snr: "senior", jr: "junior", eng: "engineer", engineer: "engineer", developer: "engineer", dev: "engineer",
  swe: "software engineer", fullstack: "full stack", "full-stack": "full stack", "back-end": "backend", "front-end": "frontend",
  mgr: "manager", tl: "team lead", lead: "lead",
};
const TITLE_STOP = new Set(["the", "a", "an", "and", "or", "of", "for", "at", "in", "to", "with", "-", "position", "role"]);

export function titleTokens(title: string): string[] {
  const words = title
    .toLowerCase()
    .replace(/\(.*?\)/g, " ") // "(C# or Java)" qualifiers don't identify the role
    .replace(/[^\p{L}\p{N}#+.\- ]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[.\-]+|[.\-]+$/g, ""))
    .filter(Boolean)
    .flatMap((w) => (TITLE_SYNONYMS[w] ?? w).split(" "))
    .filter((w) => !TITLE_STOP.has(w));
  return [...new Set(words)];
}

/** Jaccard similarity of title tokens, 0..1 */
export function titleSimilarity(a: string, b: string): number {
  const A = new Set(titleTokens(a));
  const B = new Set(titleTokens(b));
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter++;
  return inter / (A.size + B.size - inter);
}

/** One Job across Sources: same Company + same title tokens. Location is ignored (Sources spell it differently). */
export function jobDedupeKey(company: string, title: string): string {
  return `${normalizeCompany(company)}|${[...titleTokens(title)].sort().join(" ")}`;
}

/** Senders that host many employers' mail, so their domain says nothing about the Company. */
export const SHARED_SENDER_DOMAINS = [
  "linkedin.com", "greenhouse.io", "greenhouse-mail.io", "lever.co", "hire.lever.co", "ashbyhq.com", "comeet.co", "comeet.com",
  "workday.com", "myworkday.com", "smartrecruiters.com", "icims.com", "gmail.com", "outlook.com", "hotmail.com", "yahoo.com",
  "bamboohr.com", "teamtailor.com", "recruitee.com", "breezy.hr", "jobvite.com", "workable.com", "indeed.com", "glassdoor.com",
];

export function emailDomain(address: string): string {
  return (address.split("@")[1] ?? "").toLowerCase().replace(/[>\s]/g, "");
}

/** "no-replycareers@payoneer.com" -> "payoneer.com"; "mail.jobs.wix.com" -> "wix.com" */
export function registrableDomain(domain: string): string {
  const parts = domain.split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const twoLevelTld = ["co.il", "co.uk", "com.au", "org.il", "ac.il", "co.in"];
  const last2 = parts.slice(-2).join(".");
  return twoLevelTld.includes(last2) ? parts.slice(-3).join(".") : last2;
}

export function isSharedSender(domain: string): boolean {
  const d = domain.toLowerCase();
  return SHARED_SENDER_DOMAINS.some((s) => d === s || d.endsWith(`.${s}`));
}
