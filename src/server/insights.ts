import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import type { Source, Stage } from "@/db/schema";

const REACHED: Record<Stage, number> = { applied: 0, ghosted: 0, withdrawn: 0, rejected: 0, viewed: 1, interviewing: 2, offer: 3, hired: 4 };
const KIND_REACH: Record<string, number> = { viewed: 1, interview: 2, offer: 3 };
const RESPONSE_KINDS = new Set(["viewed", "interview", "offer", "rejected"]);

/** Funnel, response rates by Source / title, weekly volume, time to first response. */
export async function computeInsights(db: Db, userId: string) {
  const apps = await db.select({ app: schema.applications, title: schema.jobs.title })
    .from(schema.applications).innerJoin(schema.jobs, eq(schema.jobs.id, schema.applications.jobId))
    .where(eq(schema.applications.userId, userId));
  const sigs = await db.select({ applicationId: schema.signals.applicationId, kind: schema.signals.kind, occurredAt: schema.signals.occurredAt })
    .from(schema.signals).where(eq(schema.signals.userId, userId));
  const ivs = await db.select({ applicationId: schema.interviews.applicationId }).from(schema.interviews).where(eq(schema.interviews.userId, userId));

  const byApp = new Map<string, { reach: number; responded: boolean; firstResponse: Date | null }>();
  for (const { app } of apps) byApp.set(app.id, { reach: REACHED[app.stage], responded: app.stage !== "applied" && app.stage !== "ghosted" && app.stage !== "withdrawn", firstResponse: null });
  for (const s of sigs) {
    const a = s.applicationId && byApp.get(s.applicationId);
    if (!a) continue;
    a.reach = Math.max(a.reach, KIND_REACH[s.kind] ?? 0);
    if (RESPONSE_KINDS.has(s.kind)) {
      a.responded = true;
      if (!a.firstResponse || s.occurredAt < a.firstResponse) a.firstResponse = s.occurredAt;
    }
  }
  for (const i of ivs) { const a = byApp.get(i.applicationId); if (a) { a.reach = Math.max(a.reach, 2); a.responded = true; } }

  const total = apps.length;
  const reached = (n: number) => [...byApp.values()].filter((a) => a.reach >= n).length;
  const funnel = [
    { label: "Applied", value: total },
    { label: "Viewed", value: reached(1) },
    { label: "Interviewing", value: reached(2) },
    { label: "Offer", value: reached(3) },
    { label: "Hired", value: reached(4) },
  ];

  const rate = (list: typeof apps) => ({
    total: list.length,
    responded: list.filter(({ app }) => byApp.get(app.id)!.responded).length,
    interviews: list.filter(({ app }) => byApp.get(app.id)!.reach >= 2).length,
  });

  const sources = [...new Set(apps.map(({ app }) => app.source))] as Source[];
  const bySource = sources.map((s) => ({ key: s, ...rate(apps.filter(({ app }) => app.source === s)) })).sort((a, b) => b.total - a.total);

  const titleKey = (t: string) => t.toLowerCase().replace(/\(.*?\)/g, "").replace(/\b(sr|senior|jr|junior|lead|staff|principal)\b\.?/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim() || t;
  const titles = new Map<string, typeof apps>();
  for (const a of apps) { const k = titleKey(a.title); titles.set(k, [...(titles.get(k) ?? []), a]); }
  const byTitle = [...titles.entries()].map(([key, list]) => ({ key, ...rate(list) })).sort((a, b) => b.total - a.total).slice(0, 8);

  // Weekly volume, last 12 weeks (week starts Sunday, as in Israel).
  const weekStart = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - x.getDay()); return x; };
  const now = weekStart(new Date());
  const weeks = Array.from({ length: 12 }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - (11 - i) * 7); return { start: d, applied: 0 }; });
  for (const { app } of apps) {
    const w = weeks.find((x) => x.start.getTime() === weekStart(app.appliedAt).getTime());
    if (w) w.applied++;
  }

  const delays = apps.map(({ app }) => { const f = byApp.get(app.id)!.firstResponse; return f ? (f.getTime() - app.appliedAt.getTime()) / 86400_000 : null; })
    .filter((d): d is number => d !== null && d >= 0).sort((a, b) => a - b);
  const medianDays = delays.length ? delays[Math.floor(delays.length / 2)] : null;
  const responded = [...byApp.values()].filter((a) => a.responded).length;

  return {
    total, responseRate: total ? responded / total : 0, interviewRate: total ? reached(2) / total : 0, medianDays,
    active: apps.filter(({ app }) => ["applied", "viewed", "interviewing", "offer"].includes(app.stage)).length,
    funnel, bySource, byTitle, weeks,
  };
}
