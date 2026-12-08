/** Public careers-board systems a Watched Company can be read from (official, unauthenticated feeds). */
export const BOARDS = ["greenhouse", "lever", "ashby", "comeet", "workable", "smartrecruiters", "recruitee"] as const;
export type BoardKind = (typeof BOARDS)[number];

const BOARD_SET = new Set<string>(BOARDS);
/** A Job whose Source is a company's own careers board (shown as "Careers page"). */
export const isCareersBoard = (source: string | null | undefined) => !!source && BOARD_SET.has(source);
