import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import { issueToken } from "./auth";
import { extensionUser, pairExtension, syncConnections, syncPortal, trackJob } from "./extension";
import { listApplications } from "./tracking";
import { annotateJobs } from "./scoring";

process.env.PGLITE_DIR = "memory";

let db: Db;
let userId: string;

beforeAll(async () => {
  db = await getDb();
  const [u] = await db.insert(schema.users).values({ email: "ext@example.com", name: "Ext", passwordHash: "x" }).returning();
  userId = u.id;
});

describe("extension API", () => {
  it("pairs with a one-time code and authenticates with the token", async () => {
    await issueToken(userId, "extension_pairing", 10, "ABCD2345");
    const token = await pairExtension("abcd2345", "Chrome");
    expect(token).toBeTruthy();
    expect(await pairExtension("ABCD2345", "Chrome")).toBeNull(); // single use
    const auth = await extensionUser(new Request("http://x", { headers: { authorization: `Bearer ${token}` } }));
    expect(auth?.userId).toBe(userId);
    expect(await extensionUser(new Request("http://x", { headers: { authorization: "Bearer nope" } }))).toBeNull();
  });

  it("Track this job: save, then 'I applied' creates the Application on the same Job", async () => {
    const job = { companyName: "Wix", title: "Senior Backend Engineer", url: "https://careers.wix.com/x", source: "extension" as const, applied: false };
    const saved = await trackJob(db, userId, job);
    expect(saved.applicationId).toBeNull();
    const applied = await trackJob(db, userId, { ...job, applied: true });
    expect(applied.jobId).toBe(saved.jobId);
    expect((await listApplications(db, userId)).find((a) => a.company === "Wix")?.stage).toBe("applied");
  });

  it("MyGreenhouse inactive = silent rejection; repeated snapshots don't duplicate Signals", async () => {
    const snapshot = { portal: "mygreenhouse" as const, items: [
      { companyName: "Lemonade", roleTitle: "Platform Engineer", kind: "applied" as const },
      { companyName: "Lemonade", roleTitle: "Platform Engineer", kind: "rejected" as const },
    ] };
    expect((await syncPortal(db, userId, snapshot)).recorded).toBe(2);
    expect((await syncPortal(db, userId, snapshot)).recorded).toBe(0);
    expect((await listApplications(db, userId)).find((a) => a.company === "Lemonade")?.stage).toBe("rejected");
  });

  it("LinkedIn recommended jobs become Jobs (deduped), never Applications", async () => {
    const { syncJobs } = await import("./extension");
    const items = [
      { companyName: "Classiq", title: "Software Tech Lead", location: "Tel Aviv-Yafo (Hybrid)", url: "https://www.linkedin.com/jobs/view/1/", externalId: "1" },
      { companyName: "MCE Systems", title: "Team Lead – Platform & Backend", location: "Tel Aviv District, Israel (Hybrid)", externalId: "2" },
    ];
    expect((await syncJobs(db, userId, { items })).added).toBe(2);
    expect((await syncJobs(db, userId, { items })).added).toBe(0);
    expect((await listApplications(db, userId)).some((a) => a.company === "Classiq")).toBe(false);
  });

  it("LinkedIn Job tracker interview stage moves the Application to Interviewing", async () => {
    await syncPortal(db, userId, { portal: "linkedin_applied", items: [
      { companyName: "Legit Security", roleTitle: "Software Eng Team Lead", kind: "applied" },
      { companyName: "Legit Security", roleTitle: "Software Eng Team Lead", kind: "interview" },
    ] });
    expect((await listApplications(db, userId)).find((a) => a.company === "Legit Security")?.stage).toBe("interviewing");
  });

  it("Alerts from old LinkedIn notifications keep LinkedIn's real date", async () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 86400_000);
    await syncPortal(db, userId, { portal: "linkedin_notifications", items: [
      { companyName: "Moveo Group", roleTitle: "Senior Full stack Developer (.NET Core + React)", kind: "recruiter_outreach", occurredAt: threeDaysAgo.toISOString() },
    ] });
    const [alert] = await db.select().from(schema.notifications).where(eq(schema.notifications.kind, "recruiter_outreach"));
    expect(alert.title).toContain("Moveo Group");
    expect(Math.abs(alert.createdAt.getTime() - threeDaysAgo.getTime())).toBeLessThan(1000);
  });

  it("a job page saying 'No longer accepting applications' closes the Job; seeing it open again reopens it", async () => {
    const { syncJobDetail } = await import("./extension");
    const base = { companyName: "Ecoplant", title: "Full Stack Team Leader", location: "Herzliya (Hybrid)", externalId: "77", description: "Node.js, React and C# services", applicants: 38 };
    const { jobId } = await syncJobDetail(db, userId, { ...base, closed: true });
    let [j] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
    expect(j.closedAt).not.toBeNull();
    expect(j.applicants).toBe(38);
    expect(j.workplace).toBe("Hybrid");
    await syncJobDetail(db, userId, { ...base, applicants: 41, closed: false });
    [j] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
    expect(j.closedAt).toBeNull();
    expect(j.applicants).toBe(41);
  });

  it("lists LinkedIn Jobs known only from a list card, until their job page fills in the posting date", async () => {
    const { syncJobs, syncJobDetail, jobsMissingDetails } = await import("./extension");
    await syncJobs(db, userId, { items: [{ companyName: "SOURCIX", title: "Full Stack Engineer", location: "Tel Aviv District", externalId: "4400000001" }] });
    let { items } = await jobsMissingDetails(db, userId);
    expect(items.map((i) => i.externalId)).toContain("4400000001");
    expect(items.find((i) => i.externalId === "4400000001")?.url).toBe("https://www.linkedin.com/jobs/view/4400000001/");
    await syncJobDetail(db, userId, {
      companyName: "SOURCIX", title: "Full Stack Engineer", externalId: "4400000001", closed: false,
      postedAt: new Date(Date.now() - 90 * 86400_000).toISOString(), description: "React, Node.js", applicants: 75,
    });
    ({ items } = await jobsMissingDetails(db, userId));
    expect(items.map((i) => i.externalId)).not.toContain("4400000001");
  });

  it("MyGreenhouse search results become Jobs from the Greenhouse source, with workplace and posting date", async () => {
    const { syncJobs } = await import("./extension");
    const postedAt = new Date(Date.now() - 30 * 86400_000).toISOString();
    const r = await syncJobs(db, userId, { source: "greenhouse", items: [{
      companyName: "Hello Heart", title: "Senior Full-Stack Engineer", location: "Tel Aviv, TA", workplace: "Hybrid",
      url: "https://job-boards.greenhouse.io/helloheart/jobs/8974249002", externalId: "8974249002", postedAt,
    }] });
    expect(r.added).toBe(1);
    const [j] = await db.select().from(schema.jobs).where(eq(schema.jobs.url, "https://job-boards.greenhouse.io/helloheart/jobs/8974249002"));
    expect(j.workplace).toBe("Hybrid");
    expect(j.postedAt?.toISOString()).toBe(postedAt);
    const [src] = await db.select().from(schema.jobSources).where(eq(schema.jobSources.jobId, j.id));
    expect(src.source).toBe("greenhouse");
  });

  it("LinkedIn connections become Contacts that light up 'You know N people here'", async () => {
    await syncConnections(db, userId, { items: [
      { name: "Dana Levi", title: "Engineering Manager", company: "Wix", linkedinUrl: "https://www.linkedin.com/in/dana" },
      { name: "No Company", title: "Freelancer", company: null },
    ] });
    const [wix] = await db.select().from(schema.companies).where(eq(schema.companies.normalizedName, "wix"));
    const [row] = await annotateJobs(db, userId, [{ companyId: wix.id }]);
    expect(row.contactCount).toBe(1);
  });
});
