import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema, type Db } from "@/db";
import { setAiProvider } from "./ai";
import { ingestEmail } from "./intake";
import { listApplications, needsReview, resolveReview, undoActivity } from "./tracking";

process.env.PGLITE_DIR = "memory";

/** Fake AI: returns canned extractions keyed by subject, like Gemini would. */
const canned: Record<string, unknown> = {
  "Thank you for your application: Payoneer Careers": {
    isJobRelated: true,
    signals: [{ kind: "applied", companyName: "Payoneer", roleTitle: "Senior Backend Developer (C# or Java)", summary: "Application received" }],
    recommendations: [],
  },
  "Your application was viewed by BizTalent": {
    isJobRelated: true,
    signals: [{ kind: "viewed", companyName: "BizTalent", roleTitle: "Senior Full Stack Developer", summary: "Application viewed" }],
    recommendations: [
      { companyName: "Apple", title: "Senior Full Stack Engineer - Q", location: "Herzliya" },
      { companyName: "Zorro", title: "Senior Full Stack Engineer", location: "Tel Aviv-Yafo" },
      { companyName: "WeSki", title: "Senior Full Stack Engineer", location: "Herzliya" },
    ],
  },
  "Aidoc | Thank you for your interest in the Backend Tech Lead role": {
    isJobRelated: true,
    signals: [{ kind: "rejected", companyName: "Aidoc", roleTitle: "Backend Tech Lead", summary: "Not moving forward" }],
    recommendations: [],
  },
  "Update from Google": {
    isJobRelated: true,
    signals: [{ kind: "rejected", companyName: "Google", roleTitle: null, summary: "Not moving forward" }],
    recommendations: [],
  },
};

let db: Db;
let userId: string;
const mail = (id: string, from: string, subject: string, day: number) =>
  ingestEmail(db, userId, { gmailMessageId: id, from, subject, body: "...", receivedAt: new Date(Date.UTC(2026, 11, day)) });

beforeAll(async () => {
  setAiProvider({ generate: async (req) => JSON.stringify(canned[req.prompt.match(/Subject: (.*)/)![1]] ?? { isJobRelated: false, signals: [], recommendations: [] }) });
  db = await getDb();
  const [u] = await db.insert(schema.users).values({ email: "t@example.com", name: "T", passwordHash: "x" }).returning();
  userId = u.id;
});

describe("email intake (user's real examples)", () => {
  it("Payoneer confirmation creates an Application automatically, with undoable Activity", async () => {
    expect(await mail("m1", "no-replycareers@payoneer.com", "Thank you for your application: Payoneer Careers", 7)).toBe("stored");
    const apps = await listApplications(db, userId);
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ company: "Payoneer", stage: "applied" });
    const acts = await db.select().from(schema.activity).where(eq(schema.activity.userId, userId));
    expect(acts[0].description).toContain("Payoneer");
  });

  it("LinkedIn 'viewed' creates + advances BizTalent, and the similar jobs become Jobs, not Applications", async () => {
    await mail("m2", "LinkedIn <jobs-noreply@linkedin.com>", "Your application was viewed by BizTalent", 7);
    const apps = await listApplications(db, userId);
    expect(apps.find((a) => a.company === "BizTalent")?.stage).toBe("viewed");
    expect(apps).toHaveLength(2);
    const jobs = await db.select().from(schema.jobs).where(eq(schema.jobs.userId, userId));
    expect(jobs.map((j) => j.title)).toEqual(expect.arrayContaining(["Senior Full Stack Engineer - Q", "Senior Full Stack Engineer"]));
  });

  it("Aidoc rejection for an untracked role creates the Application already Rejected", async () => {
    await mail("m3", "no-reply@aidoc.com", "Aidoc | Thank you for your interest in the Backend Tech Lead role", 7);
    const aidoc = (await listApplications(db, userId)).find((a) => a.company === "Aidoc");
    expect(aidoc?.stage).toBe("rejected");
  });

  it("the same email twice is ignored", async () => {
    expect(await mail("m3", "no-reply@aidoc.com", "Aidoc | Thank you for your interest in the Backend Tech Lead role", 7)).toBe("duplicate");
  });

  it("non-job mail never reaches the AI or the database", async () => {
    expect(await mail("m4", "statements@bank.co.il", "Your monthly statement", 7)).toBe("filtered");
  });

  it("undo reverses an automatic Stage change", async () => {
    const acts = await db.select().from(schema.activity).where(eq(schema.activity.kind, "stage_changed"));
    const aidocChange = acts.find((a) => a.description.includes("Aidoc"))!;
    await undoActivity(db, userId, aidocChange.id);
    expect((await listApplications(db, userId)).find((a) => a.company === "Aidoc")?.stage).toBe("applied");
  });

  it("an ambiguous Google rejection goes to Needs Review; the User's pick is applied", async () => {
    const { upsertJob, createApplication } = await import("./tracking");
    for (const t of ["Backend Engineer", "Platform Engineer", "Site Reliability Engineer"]) {
      const { job } = await upsertJob(db, userId, { companyName: "Google", companyDomain: "google.com", title: t, source: "manual" });
      await createApplication(db, userId, job.id, { source: "manual", auto: false });
    }
    await mail("m5", "no-reply@google.com", "Update from Google", 8);
    const queue = await needsReview(db, userId);
    expect(queue).toHaveLength(1);
    expect(queue[0].candidateApps).toHaveLength(3);
    const sre = queue[0].candidateApps.find((a) => a.title === "Site Reliability Engineer")!;
    await resolveReview(db, userId, queue[0].id, { applicationId: sre.id });
    expect((await listApplications(db, userId)).find((a) => a.id === sre.id)?.stage).toBe("rejected");
    expect(await needsReview(db, userId)).toHaveLength(0);
  });
});
