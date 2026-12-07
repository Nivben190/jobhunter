import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { getSession } from "@/server/auth";

/**
 * Live updates without page reloads. The client polls this every ~15s (only while the tab is visible).
 * Returns notifications newer than `since`, badge counts, and a `version` that changes whenever the
 * User's data changes (new Signal, Activity, Job or Stage move) so the page can refresh itself.
 */
export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || s.session.pending2fa) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const uid = s.user.id;
  const since = new Date(Number(req.nextUrl.searchParams.get("since")) || Date.now() - 60_000);
  const { notifications: n, signals, activity, jobs, applications } = schema;

  const [fresh, unread, review, vN, vS, vA, vJ, vApp] = await Promise.all([
    db.select({ id: n.id, kind: n.kind, title: n.title, body: n.body, url: n.url, createdAt: n.createdAt })
      .from(n).where(and(eq(n.userId, uid), gt(n.createdAt, since))).orderBy(desc(n.createdAt)).limit(5),
    db.select({ id: n.id }).from(n).where(and(eq(n.userId, uid), isNull(n.readAt))),
    db.select({ id: signals.id }).from(signals).where(and(eq(signals.userId, uid), eq(signals.status, "needs_review"))),
    db.select({ t: n.createdAt }).from(n).where(eq(n.userId, uid)).orderBy(desc(n.createdAt)).limit(1),
    db.select({ t: signals.createdAt }).from(signals).where(eq(signals.userId, uid)).orderBy(desc(signals.createdAt)).limit(1),
    db.select({ t: activity.createdAt }).from(activity).where(eq(activity.userId, uid)).orderBy(desc(activity.createdAt)).limit(1),
    db.select({ t: jobs.firstSeenAt }).from(jobs).where(eq(jobs.userId, uid)).orderBy(desc(jobs.firstSeenAt)).limit(1),
    db.select({ t: applications.updatedAt }).from(applications).where(eq(applications.userId, uid)).orderBy(desc(applications.updatedAt)).limit(1),
  ]);
  const ts = (r: { t: Date }[]) => r[0]?.t.getTime() ?? 0;

  return NextResponse.json({
    now: Date.now(),
    notifications: fresh.map((x) => ({ ...x, createdAt: x.createdAt.getTime() })),
    unread: unread.length,
    needsReview: review.length,
    version: Math.max(ts(vN), ts(vS), ts(vA), ts(vJ), ts(vApp)),
  }, { headers: { "cache-control": "no-store" } });
}
