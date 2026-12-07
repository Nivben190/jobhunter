import { and, desc, eq, ilike, or } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { getSession } from "@/server/auth";

/** Command-palette search across the User's Applications and Jobs. */
export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || s.session.pending2fa) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ applications: [], jobs: [] });
  const db = await getDb();
  const { jobs, companies, applications } = schema;
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const match = or(ilike(jobs.title, like), ilike(companies.name, like));

  const [apps, js] = await Promise.all([
    db.select({ id: applications.id, stage: applications.stage, title: jobs.title, company: companies.name })
      .from(applications).innerJoin(jobs, eq(jobs.id, applications.jobId)).innerJoin(companies, eq(companies.id, applications.companyId))
      .where(and(eq(applications.userId, s.user.id), match)).orderBy(desc(applications.lastSignalAt)).limit(6),
    db.select({ id: jobs.id, title: jobs.title, company: companies.name, score: jobs.matchScore, url: jobs.url })
      .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId))
      .where(and(eq(jobs.userId, s.user.id), match)).orderBy(desc(jobs.firstSeenAt)).limit(6),
  ]);
  return NextResponse.json({ applications: apps, jobs: js });
}
