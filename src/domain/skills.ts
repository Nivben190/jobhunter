/** Requirement tags found in a Job's title + description, for instant filtering ("show me C# jobs"). */

const SKILLS: [label: string, pattern: RegExp][] = [
  ["C#", /(^|[^\w])c#(?![\w#])|\bc\s?sharp\b/i],
  [".NET", /(^|[^\w])\.net\b|\bdotnet\b|\basp\.net\b/i],
  ["Java", /\bjava\b(?!\s*script)/i],
  ["Kotlin", /\bkotlin\b/i],
  ["Go", /\bgolang\b|\bgo\b(?=\s*(?:lang|,|\/|\)|developer|engineer|\s+and\b|\s+or\b))/i],
  ["Python", /\bpython\b/i],
  ["Node.js", /\bnode(?:\.?js)?\b/i],
  ["TypeScript", /\btypescript\b|\bts\b(?=\s*[,/)])/i],
  ["JavaScript", /\bjavascript\b|\bjs\b(?=\s*[,/)])/i],
  ["React", /\breact(?:\.?js)?\b(?!\s*native)/i],
  ["Angular", /\bangular\b/i],
  ["Vue", /\bvue(?:\.?js)?\b/i],
  ["C++", /(^|[^\w])c\+\+/i],
  ["Rust", /\brust\b/i],
  ["Ruby", /\bruby\b|\brails\b/i],
  ["PHP", /\bphp\b/i],
  ["SQL", /\bsql\b|\bpostgres(?:ql)?\b|\bmysql\b/i],
  ["MongoDB", /\bmongo(?:db)?\b/i],
  ["Redis", /\bredis\b/i],
  ["Kafka", /\bkafka\b/i],
  ["AWS", /\baws\b|\bamazon web services\b/i],
  ["Azure", /\bazure\b/i],
  ["GCP", /\bgcp\b|\bgoogle cloud\b/i],
  ["Kubernetes", /\bkubernetes\b|\bk8s\b/i],
  ["Docker", /\bdocker\b/i],
  ["Microservices", /\bmicro-?services?\b/i],
  ["AI/ML", /\bmachine learning\b|\bllms?\b|\bgen(?:erative)?\s?ai\b|\bml\b|\bai\b/i],
];

export const SKILL_LABELS = SKILLS.map(([l]) => l);

export function extractSkills(...texts: (string | null | undefined)[]): string[] {
  const text = texts.filter(Boolean).join("\n");
  if (!text) return [];
  return SKILLS.filter(([, re]) => re.test(text)).map(([l]) => l);
}

/** "Tel Aviv-Yafo (Hybrid)" / "Remote" / description hints → workplace type. */
export function detectWorkplace(...texts: (string | null | undefined)[]): "Remote" | "Hybrid" | "On-site" | null {
  const t = texts.filter(Boolean).join(" ").toLowerCase();
  if (/\bhybrid\b/.test(t)) return "Hybrid";
  if (/\bon-?site\b/.test(t)) return "On-site";
  if (/\bremote\b/.test(t)) return "Remote";
  return null;
}

/** "26 applicants" / "38 people clicked apply" / "Over 100 applicants" → number */
export function parseApplicants(text: string | null | undefined): number | null {
  const m = (text ?? "").match(/(?:over\s+)?(\d[\d,]*)\s+(?:applicants|people clicked apply)/i);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}
