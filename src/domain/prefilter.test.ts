import { describe, expect, it } from "vitest";
import { prefilter } from "./prefilter";

describe("prefilter", () => {
  it("passes the user's real examples", () => {
    expect(prefilter({ from: "LinkedIn <jobs-noreply@linkedin.com>", subject: "Your application was viewed by BizTalent" }).pass).toBe(true);
    expect(prefilter({ from: "no-replycareers@payoneer.com", subject: "Thank you for your application: Payoneer Careers" }).pass).toBe(true);
    expect(prefilter({ from: "no-reply@aidoc.com", subject: "Aidoc | Thank you for your interest in the Backend Tech Lead role" }).pass).toBe(true);
  });

  it("passes ATS senders and tracked company domains with no keywords", () => {
    expect(prefilter({ from: "no-reply@us.greenhouse-mail.io", subject: "Hello" }).pass).toBe(true);
    expect(prefilter({ from: "dana@wix.com", subject: "Quick chat?" }, ["wix.com"]).pass).toBe(true);
  });

  it("passes Hebrew recruiting mail", () => {
    expect(prefilter({ from: "hr@someco.co.il", subject: "זימון לראיון עבודה" }).pass).toBe(true);
    expect(prefilter({ from: "hr@someco.co.il", subject: "תודה על הגשת המועמדות" }).pass).toBe(true);
  });

  it("blocks unrelated mail", () => {
    expect(prefilter({ from: "statements@bank.co.il", subject: "Your monthly statement" }).pass).toBe(false);
    expect(prefilter({ from: "mom@gmail.com", subject: "Dinner on Friday" }).pass).toBe(false);
    expect(prefilter({ from: "notifications-noreply@linkedin.com", subject: "Dana reacted to your post" }).pass).toBe(false);
  });
});
