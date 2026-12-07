import type { SignalKind, Stage } from "@/db/schema";

export type StageState = { stage: Stage; stageBeforeGhosted: Stage | null };

export type SignalOutcome =
  | { type: "change"; stage: Stage; stageBeforeGhosted: null }
  | { type: "noop" }
  | { type: "review"; reason: string };

const RANK: Partial<Record<Stage, number>> = { applied: 0, viewed: 1, interviewing: 2, offer: 3 };
const CLOSED: Stage[] = ["rejected", "withdrawn", "hired"];

const SIGNAL_TARGET: Record<SignalKind, Stage | null> = {
  applied: "applied",
  viewed: "viewed",
  interview: "interviewing",
  offer: "offer",
  rejected: "rejected",
  recruiter_outreach: null,
  other: null,
};

export const STAGE_LABEL: Record<Stage, string> = {
  applied: "Applied", viewed: "Viewed", interviewing: "Interviewing", offer: "Offer",
  hired: "Hired", rejected: "Rejected", withdrawn: "Withdrawn", ghosted: "Ghosted",
};

export const BOARD_STAGES: Stage[] = ["applied", "viewed", "interviewing", "offer", "hired", "rejected", "ghosted", "withdrawn"];

export const isOpen = (s: Stage) => s in RANK;

/**
 * What a Signal does to an Application's Stage.
 * Signals only move forward; anything that would reopen a closed Application goes to Needs Review.
 * A Ghosted Application first reverts to its previous Stage, then the Signal applies.
 */
export function applySignal(current: StageState, kind: SignalKind): SignalOutcome {
  const wasGhosted = current.stage === "ghosted";
  const effective: Stage = wasGhosted ? current.stageBeforeGhosted ?? "applied" : current.stage;
  const target = SIGNAL_TARGET[kind];
  const revert = (): SignalOutcome => (wasGhosted ? { type: "change", stage: effective, stageBeforeGhosted: null } : { type: "noop" });

  if (CLOSED.includes(effective)) {
    // Late "applied"/"viewed" news (e.g. LinkedIn "viewed" after a rejection email) can't reopen anything.
    if (target === null || target === effective || target === "applied" || target === "viewed") return { type: "noop" };
    return { type: "review", reason: `Application is ${STAGE_LABEL[effective]}, but a "${kind}" email arrived` };
  }
  if (target === null) return revert();
  if (target === "rejected") return { type: "change", stage: "rejected", stageBeforeGhosted: null };

  const from = RANK[effective]!;
  const to = RANK[target]!;
  if (to > from) return { type: "change", stage: target, stageBeforeGhosted: null };
  return revert();
}

/** The User may set any Stage. */
export function setStageByUser(from: Stage, to: Stage): StageState {
  return { stage: to, stageBeforeGhosted: to === "ghosted" ? from : null };
}

export function shouldGhost(stage: Stage, lastSignalAt: Date, now: Date, ghostedDays: number): boolean {
  if (stage !== "applied" && stage !== "viewed") return false;
  return now.getTime() - lastSignalAt.getTime() >= ghostedDays * 86400000;
}
