import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { getSession } from "@/server/auth";
import { listApplications } from "@/server/tracking";

/** Data export (T33): everything the User owns, as JSON, or Applications as CSV. */
export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || s.session.pending2fa) return new NextResponse("unauthorized", { status: 401 });
  const db = await getDb();
  const uid = s.user.id;
  const stamp = new Date().toISOString().slice(0, 10);

  if (req.nextUrl.searchParams.get("format") === "csv") {
    const rows = await listApplications(db, uid);
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      ["Company", "Role", "Stage", "Source", "Applied", "Last update", "Location", "Link", "Salary expectation"].join(","),
      ...rows.map((r) => [r.company, r.title, r.stage, r.source, r.appliedAt.toISOString(), r.lastSignalAt.toISOString(), r.location, r.url, r.salaryExpectation].map(esc).join(",")),
    ].join("\n");
    return new NextResponse(`﻿${csv}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="applications-${stamp}.csv"` } });
  }

  const [companies, jobs, applications, signals, jobEmails, interviews, contacts, notes, profile, watched, activity] = await Promise.all([
    db.select().from(schema.companies).where(eq(schema.companies.userId, uid)),
    db.select().from(schema.jobs).where(eq(schema.jobs.userId, uid)),
    db.select().from(schema.applications).where(eq(schema.applications.userId, uid)),
    db.select().from(schema.signals).where(eq(schema.signals.userId, uid)),
    db.select().from(schema.jobEmails).where(eq(schema.jobEmails.userId, uid)),
    db.select().from(schema.interviews).where(eq(schema.interviews.userId, uid)),
    db.select().from(schema.contacts).where(eq(schema.contacts.userId, uid)),
    db.select().from(schema.notes).where(eq(schema.notes.userId, uid)),
    db.select().from(schema.searchProfiles).where(eq(schema.searchProfiles.userId, uid)),
    db.select().from(schema.watchedCompanies).where(eq(schema.watchedCompanies.userId, uid)),
    db.select().from(schema.activity).where(eq(schema.activity.userId, uid)),
  ]);
  const { passwordHash: _p, totpSecret: _t, ...account } = s.user;
  const body = JSON.stringify({ exportedAt: new Date(), account, searchProfile: profile[0] ?? null, companies, jobs, applications, signals, jobEmails, interviews, contacts, notes, watchedCompanies: watched, activity }, null, 2);
  return new NextResponse(body, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="job-hunt-export-${stamp}.json"` } });
}
