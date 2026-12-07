import { describe, expect, it } from "vitest";
import { applySignal, setStageByUser, shouldGhost } from "./stages";

describe("applySignal", () => {
  it("moves forward", () => {
    expect(applySignal({ stage: "applied", stageBeforeGhosted: null }, "viewed")).toEqual({ type: "change", stage: "viewed", stageBeforeGhosted: null });
    expect(applySignal({ stage: "viewed", stageBeforeGhosted: null }, "interview")).toMatchObject({ type: "change", stage: "interviewing" });
    expect(applySignal({ stage: "interviewing", stageBeforeGhosted: null }, "offer")).toMatchObject({ type: "change", stage: "offer" });
  });

  it("rejects from any open stage", () => {
    for (const stage of ["applied", "viewed", "interviewing", "offer"] as const) {
      expect(applySignal({ stage, stageBeforeGhosted: null }, "rejected")).toMatchObject({ type: "change", stage: "rejected" });
    }
  });

  it("never moves backwards: late informational signals are recorded without a Stage change", () => {
    expect(applySignal({ stage: "interviewing", stageBeforeGhosted: null }, "viewed")).toEqual({ type: "noop" });
    expect(applySignal({ stage: "viewed", stageBeforeGhosted: null }, "applied")).toEqual({ type: "noop" });
    expect(applySignal({ stage: "offer", stageBeforeGhosted: null }, "interview")).toEqual({ type: "noop" });
  });

  it("sends signals that would reopen a closed Application to Needs Review", () => {
    expect(applySignal({ stage: "rejected", stageBeforeGhosted: null }, "interview")).toMatchObject({ type: "review" });
    expect(applySignal({ stage: "withdrawn", stageBeforeGhosted: null }, "offer")).toMatchObject({ type: "review" });
    expect(applySignal({ stage: "hired", stageBeforeGhosted: null }, "rejected")).toMatchObject({ type: "review" });
  });

  it("records late viewed/applied news on closed Applications without review", () => {
    expect(applySignal({ stage: "rejected", stageBeforeGhosted: null }, "viewed")).toEqual({ type: "noop" });
    expect(applySignal({ stage: "rejected", stageBeforeGhosted: null }, "applied")).toEqual({ type: "noop" });
  });

  it("treats a duplicate rejection as a noop", () => {
    expect(applySignal({ stage: "rejected", stageBeforeGhosted: null }, "rejected")).toEqual({ type: "noop" });
  });

  it("reverts Ghosted on any later Signal, then applies it", () => {
    expect(applySignal({ stage: "ghosted", stageBeforeGhosted: "viewed" }, "other")).toEqual({ type: "change", stage: "viewed", stageBeforeGhosted: null });
    expect(applySignal({ stage: "ghosted", stageBeforeGhosted: "applied" }, "interview")).toEqual({ type: "change", stage: "interviewing", stageBeforeGhosted: null });
    expect(applySignal({ stage: "ghosted", stageBeforeGhosted: "viewed" }, "rejected")).toMatchObject({ type: "change", stage: "rejected" });
  });

  it("ignores signals with no Stage meaning on open Applications", () => {
    expect(applySignal({ stage: "applied", stageBeforeGhosted: null }, "recruiter_outreach")).toEqual({ type: "noop" });
  });
});

describe("setStageByUser", () => {
  it("allows any stage and clears ghost memory", () => {
    expect(setStageByUser("interviewing", "applied")).toEqual({ stage: "applied", stageBeforeGhosted: null });
    expect(setStageByUser("rejected", "withdrawn")).toEqual({ stage: "withdrawn", stageBeforeGhosted: null });
  });
  it("remembers the previous stage when the User marks Ghosted", () => {
    expect(setStageByUser("viewed", "ghosted")).toEqual({ stage: "ghosted", stageBeforeGhosted: "viewed" });
  });
});

describe("shouldGhost", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);
  it("ghosts Applied/Viewed after the configured silence", () => {
    expect(shouldGhost("applied", daysAgo(21), now, 21)).toBe(true);
    expect(shouldGhost("viewed", daysAgo(30), now, 21)).toBe(true);
    expect(shouldGhost("applied", daysAgo(20), now, 21)).toBe(false);
  });
  it("never ghosts other stages", () => {
    expect(shouldGhost("interviewing", daysAgo(60), now, 21)).toBe(false);
    expect(shouldGhost("rejected", daysAgo(60), now, 21)).toBe(false);
  });
});
