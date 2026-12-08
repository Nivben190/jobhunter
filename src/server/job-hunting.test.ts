import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import { setAiProvider } from "./ai";
import { getApplyKit } from "./apply-kit";
import { detectBoard, fetchBoard } from "./boards";
import { applyKitForPage, searchPages, trackJob } from "./extension";
import { alertHotMatches } from "./scoring";
import { upsertJob } from "./tracking";

process.env.PGLITE_DIR = "memory";

let db: Db;
let userId: string;

const DAY = 86400_000;

beforeAll(async () => {
  db = await getDb();
  const [u] = await db.insert(schema.users).values({ email: "hunt@example.com", name: "Dana Levi", passwordHash: "x", hotScore: 85 }).returning();
  userId = u.id;
  await db.insert(schema.searchProfiles).values({
    userId, cvText: "Dana Levi — 6 years backend: Node.js, C#, Postgres at Acme.", targetTitles: ["Backend Engineer", "Full Stack Engineer"], locations: ["Tel Aviv"],
    applicant: { phone: "+972 50 111 2222" },
  });
});

afterEach(() => { setAiProvider(null); vi.unstubAllGlobals(); });

async function scoredJob(company: string, title: string, score: number, extra: Partial<typeof schema.jobs.$inferInsert> = {}) {
  const { job } = await upsertJob(db, userId, { companyName: company, title, source: "linkedin" });
  await db.update(schema.jobs).set({ matchScore: score, matchReason: `${company} fits`, matchProfileVersion: 1, ...extra }).where(eq(schema.jobs.id, job.id));
  return job.id;
}

const hotAlerts = () => db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, "hot_job")));

describe("Hot Match Alerts", () => {
  it("alert once for fresh Jobs from any Source at or above the User's threshold; never for low scores or old postings", async () => {
    await scoredJob("Lusha", "Senior Backend Engineer", 92, { applicants: 12 });
    await scoredJob("Monday", "Backend Engineer", 70);
    await scoredJob("OldCo", "Backend Engineer", 95, { postedAt: new Date(Date.now() - 60 * DAY) });

    expect(await alertHotMatches(db, userId)).toBe(1);
    const alerts = await hotAlerts();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toBe("92 match: Lusha · Senior Backend Engineer");
    expect(alerts[0].body).toContain("early: 12 applicants");

    expect(await alertHotMatches(db, userId)).toBe(0); // each Job alerts at most once
  });

  it("a big sync sends the best three individually and the rest as one summary", async () => {
    for (const [i, c] of ["A1", "A2", "A3", "A4", "A5"].entries()) await scoredJob(c, "Full Stack Engineer", 86 + i);
    const before = (await hotAlerts()).length;
    expect(await alertHotMatches(db, userId)).toBe(5);
    const fresh = (await hotAlerts()).slice(before).map((a) => a.title);
    expect(fresh).toHaveLength(4);
    expect(fresh).toContain("2 more hot matches");
  });
});

describe("careers boards", () => {
  it("recognises Workable, SmartRecruiters and Recruitee careers URLs", async () => {
    expect(await detectBoard("https://apply.workable.com/lemonade/")).toEqual({ board: "workable", token: "lemonade" });
    expect(await detectBoard("https://jobs.smartrecruiters.com/BoschGroup/744000166045809")).toEqual({ board: "smartrecruiters", token: "BoschGroup" });
    expect(await detectBoard("https://bunq.recruitee.com/")).toEqual({ board: "recruitee", token: "bunq" });
  });

  it("reads Recruitee offers into Jobs with location, link and posting date", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ offers: [
      { id: 7, title: "Backend Engineer", careers_url: "https://careers.bunq.com/o/backend", location: "Amsterdam, Netherlands", description: "<p>Go &amp; Postgres</p>", published_at: "2026-12-08 16:30:20 UTC", status: "published" },
      { id: 8, title: "Draft role", careers_url: "x", status: "draft" },
    ] })));
    const jobs = await fetchBoard("recruitee", "bunq");
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ externalId: "7", title: "Backend Engineer", location: "Amsterdam, Netherlands", url: "https://careers.bunq.com/o/backend", description: "Go & Postgres" });
    expect(jobs[0].postedAt?.toISOString()).toBe("2026-12-08T16:30:20.000Z");
  });
});

describe("applying", () => {
  const kitJson = { coverLetter: "I build Node.js and Postgres backends at Acme — exactly what this role needs. Dana Levi", pitch: "Backend engineer.", fitBullets: ["Node.js at Acme"], gaps: [], answers: [{ question: "Why us?", answer: "Because." }] };

  it("Apply Kit is written once per Search Profile version and then served from the Job", async () => {
    let calls = 0;
    setAiProvider({ generate: async () => { calls++; return JSON.stringify(kitJson); } });
    const jobId = await scoredJob("Blockaid", "Backend Engineer", 80);
    const kit = await getApplyKit(db, userId, jobId);
    expect(kit.coverLetter).toContain("Acme");
    await getApplyKit(db, userId, jobId);
    expect(calls).toBe(1);
    await getApplyKit(db, userId, jobId, { refresh: true });
    expect(calls).toBe(2);
  });

  it("the extension's Fill gets contact details (falling back to the account) and the kit for the page's job", async () => {
    setAiProvider({ generate: async () => JSON.stringify(kitJson) });
    const r = await applyKitForPage(db, userId, { companyName: "Gini Apps", title: "Full Stack Engineer", url: "https://jobs.lever.co/giniapps/1", source: "lever" });
    expect(r.applicant).toMatchObject({ firstName: "Dana", lastName: "Levi", email: "hunt@example.com", phone: "+972 50 111 2222", fullName: "Dana Levi" });
    expect(r.kit?.coverLetter).toContain("Acme");
  });

  it("a submitted application form becomes an Application, logged in Activity so it can be undone", async () => {
    const r = await trackJob(db, userId, { companyName: "SOURCIX", title: "Backend Engineer", url: "https://job-boards.greenhouse.io/sourcix/jobs/1", source: "greenhouse", applied: true, detected: true });
    expect(r.applicationId).toBeTruthy();
    const log = await db.select().from(schema.activity).where(eq(schema.activity.applicationId, r.applicationId!));
    expect(log[0]?.description).toContain("the application form you submitted");
    expect(log[0]?.undo).toEqual({ type: "delete_application", applicationId: r.applicationId });
  });
});

describe("job searches", () => {
  it("default to LinkedIn searches for the target titles, last 24h, newest first; saved URLs win", async () => {
    const { urls } = await searchPages(db, userId);
    expect(urls).toHaveLength(2);
    expect(urls[0]).toBe("https://www.linkedin.com/jobs/search/?keywords=Backend%20Engineer&location=Tel%20Aviv&f_TPR=r86400&sortBy=DD");
    await db.update(schema.searchProfiles).set({ searchUrls: ["https://my.greenhouse.io/jobs/search?query=go"] }).where(eq(schema.searchProfiles.userId, userId));
    expect((await searchPages(db, userId)).urls).toEqual(["https://my.greenhouse.io/jobs/search?query=go"]);
  });
});
