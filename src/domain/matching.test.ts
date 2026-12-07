import { describe, expect, it } from "vitest";
import { matchSignal, type MatchableApplication } from "./matching";
import { jobDedupeKey, normalizeCompany, registrableDomain, titleSimilarity } from "./normalize";

const google: MatchableApplication[] = [
  { id: "g1", companyName: "Google", companyDomains: ["google.com"], jobTitle: "Backend Engineer" },
  { id: "g2", companyName: "Google", companyDomains: ["google.com"], jobTitle: "Platform Engineer" },
  { id: "g3", companyName: "Google", companyDomains: ["google.com"], jobTitle: "Site Reliability Engineer" },
];

describe("normalize", () => {
  it("strips careers/legal noise from company names", () => {
    expect(normalizeCompany("Payoneer Careers")).toBe("payoneer");
    expect(normalizeCompany("Aidoc Hiring Team")).toBe("aidoc");
    expect(normalizeCompany("Wix.com Ltd.")).toBe("wix com");
  });
  it("finds registrable domains", () => {
    expect(registrableDomain("mail.jobs.wix.com")).toBe("wix.com");
    expect(registrableDomain("hr.company.co.il")).toBe("company.co.il");
  });
  it("treats Sr./Developer synonyms as the same title", () => {
    expect(titleSimilarity("Sr. Backend Developer", "Senior Backend Engineer")).toBe(1);
    expect(titleSimilarity("Senior Backend Developer (C# or Java)", "Senior Backend Developer")).toBe(1);
  });
  it("dedupes the same Job across sources regardless of wording noise", () => {
    expect(jobDedupeKey("Zorro", "Senior Full Stack Engineer")).toBe(jobDedupeKey("Zorro Ltd", "Sr. Full-Stack Developer"));
  });
});

describe("matchSignal", () => {
  it("Google rejection naming no role -> Needs Review with all 3 candidates", () => {
    const d = matchSignal({ kind: "rejected", companyName: "Google", roleTitle: null, fromAddress: "no-reply@google.com" }, google);
    expect(d).toMatchObject({ type: "review", candidates: ["g1", "g2", "g3"] });
  });

  it("Google rejection naming the role -> matches that Application", () => {
    const d = matchSignal({ kind: "rejected", companyName: "Google", roleTitle: "Site Reliability Engineer", fromAddress: "no-reply@google.com" }, google);
    expect(d).toEqual({ type: "match", applicationId: "g3" });
  });

  it("Payoneer confirmation with no Application -> create", () => {
    const d = matchSignal({ kind: "applied", companyName: "Payoneer", roleTitle: "Senior Backend Developer (C# or Java)", fromAddress: "no-replycareers@payoneer.com" }, []);
    expect(d).toEqual({ type: "create" });
  });

  it("Aidoc rejection matches the tracked Application", () => {
    const apps = [{ id: "a1", companyName: "Aidoc", companyDomains: [], jobTitle: "Backend Tech Lead" }];
    const d = matchSignal({ kind: "rejected", companyName: "Aidoc", roleTitle: "Backend Tech Lead", fromAddress: "no-reply@aidoc.com" }, apps);
    expect(d).toEqual({ type: "match", applicationId: "a1" });
  });

  it("LinkedIn 'viewed' from a shared sender still matches by company name", () => {
    const apps = [{ id: "b1", companyName: "BizTalent", companyDomains: [], jobTitle: "Senior Full Stack Developer" }];
    const d = matchSignal({ kind: "viewed", companyName: "BizTalent", roleTitle: "Senior Full Stack Developer", fromAddress: "jobs-noreply@linkedin.com" }, apps);
    expect(d).toEqual({ type: "match", applicationId: "b1" });
  });

  it("applying to a second role at a known Company creates a new Application", () => {
    const d = matchSignal({ kind: "applied", companyName: "Google", roleTitle: "Product Manager" }, google);
    expect(d).toEqual({ type: "create" });
  });

  it("matches by the sender's own domain when the company name differs", () => {
    const apps = [{ id: "m1", companyName: "monday.com", companyDomains: ["monday.com"], jobTitle: "Backend Engineer" }];
    const d = matchSignal({ kind: "interview", companyName: "monday", roleTitle: null, fromAddress: "talent@monday.com" }, apps);
    expect(d).toEqual({ type: "match", applicationId: "m1" });
  });

  it("recruiter outreach with no Application is kept as information only", () => {
    expect(matchSignal({ kind: "recruiter_outreach", companyName: "Apple", roleTitle: "Senior Engineer" }, [])).toEqual({ type: "none" });
  });
});
