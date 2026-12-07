import type { Stage } from "@/db/schema";
import { STAGE_LABEL } from "@/domain/stages";

/** One fixed colour per Stage, used everywhere (badges, board columns, funnel). */
export const STAGE_STYLE: Record<Stage, { badge: string; dot: string; hex: string }> = {
  applied: { badge: "bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-950/60 dark:text-blue-300", dot: "bg-blue-500", hex: "#3b82f6" },
  viewed: { badge: "bg-cyan-50 text-cyan-700 ring-cyan-600/20 dark:bg-cyan-950/60 dark:text-cyan-300", dot: "bg-cyan-500", hex: "#06b6d4" },
  interviewing: { badge: "bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300", dot: "bg-amber-500", hex: "#f59e0b" },
  offer: { badge: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300", dot: "bg-emerald-500", hex: "#10b981" },
  hired: { badge: "bg-green-100 text-green-800 ring-green-600/30 dark:bg-green-950/60 dark:text-green-300", dot: "bg-green-600", hex: "#16a34a" },
  rejected: { badge: "bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/60 dark:text-rose-300", dot: "bg-rose-500", hex: "#f43f5e" },
  withdrawn: { badge: "bg-zinc-100 text-zinc-600 ring-zinc-500/20 dark:bg-zinc-800 dark:text-zinc-400", dot: "bg-zinc-400", hex: "#a1a1aa" },
  ghosted: { badge: "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-950/60 dark:text-violet-300", dot: "bg-violet-400", hex: "#a78bfa" },
};

export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${STAGE_STYLE[stage].badge}`}>
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function ScoreBadge({ score }: { score: number | null }) {
  if (score == null) return <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-500 dark:bg-zinc-800">—</span>;
  const tone = score >= 85 ? "bg-emerald-600 text-white" : score >= 70 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
  return <span className={`rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>{score}</span>;
}

export function timeAgo(d: Date | string | null): string {
  if (!d) return "";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
