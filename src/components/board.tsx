"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { setStageAction } from "@/app/(app)/actions";
import type { Stage } from "@/db/schema";
import { BOARD_STAGES, STAGE_LABEL } from "@/domain/stages";
import { STAGE_STYLE, timeAgo } from "./stage";

export type BoardCard = { id: string; stage: Stage; title: string; company: string; lastSignalAt: string; location: string | null };

export function Board({ cards }: { cards: BoardCard[] }) {
  const [, start] = useTransition();
  const [optimistic, move] = useOptimistic(cards, (state, m: { id: string; stage: Stage }) => state.map((c) => (c.id === m.id ? { ...c, stage: m.stage } : c)));

  const drop = (stage: Stage, id: string) => {
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    start(async () => { move({ id, stage }); await setStageAction(id, stage); });
  };

  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
      {BOARD_STAGES.map((stage) => {
        const list = optimistic.filter((c) => c.stage === stage);
        return (
          <div key={stage} className="flex w-64 shrink-0 flex-col rounded-xl bg-zinc-100/70 p-2 dark:bg-zinc-900/60"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(stage, e.dataTransfer.getData("text/plain"))}>
            <div className="mb-2 flex items-center gap-2 px-1.5 pt-1 text-sm font-medium">
              <span className={`h-2 w-2 rounded-full ${STAGE_STYLE[stage].dot}`} />{STAGE_LABEL[stage]}
              <span className="ml-auto text-xs text-zinc-400">{list.length}</span>
            </div>
            <div className="flex min-h-24 flex-col gap-2">
              {list.map((c) => (
                <Link key={c.id} href={`/applications?open=${c.id}`} scroll={false} draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
                  className="card cursor-grab p-3 shadow-xs transition hover:border-accent-500/50 active:cursor-grabbing">
                  <p className="truncate text-sm font-medium">{c.company}</p>
                  <p className="muted truncate text-xs">{c.title}</p>
                  <p className="mt-1.5 text-[11px] text-zinc-400">{timeAgo(c.lastSignalAt)}</p>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StageSelect({ id, stage }: { id: string; stage: Stage }) {
  const [pending, start] = useTransition();
  return (
    <select className="input w-auto py-1 text-xs" value={stage} disabled={pending} onChange={(e) => start(() => setStageAction(id, e.target.value as Stage))}>
      {BOARD_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
    </select>
  );
}
