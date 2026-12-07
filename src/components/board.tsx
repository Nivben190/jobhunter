"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setStageAction } from "@/app/(app)/actions";
import type { Stage } from "@/db/schema";
import { BOARD_STAGES, STAGE_LABEL } from "@/domain/stages";
import { STAGE_STYLE, timeAgo } from "./stage";
import { useToast } from "./toast";
import { Avatar } from "./ui";

export type BoardCard = { id: string; stage: Stage; title: string; company: string; lastSignalAt: string; location: string | null };

export function Board({ cards }: { cards: BoardCard[] }) {
  const [, start] = useTransition();
  const toast = useToast();
  const [over, setOver] = useState<Stage | null>(null);
  const [optimistic, move] = useOptimistic(cards, (state, m: { id: string; stage: Stage }) => state.map((c) => (c.id === m.id ? { ...c, stage: m.stage } : c)));

  const drop = (stage: Stage, id: string) => {
    setOver(null);
    const card = optimistic.find((c) => c.id === id);
    if (!card || card.stage === stage) return;
    start(async () => {
      move({ id, stage });
      await setStageAction(id, stage);
      toast({ title: `${card.company} → ${STAGE_LABEL[stage]}`, tone: "success" });
    });
  };

  return (
    <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-6 md:-mx-8 md:px-8">
      {BOARD_STAGES.map((stage) => {
        const list = optimistic.filter((c) => c.stage === stage);
        const style = STAGE_STYLE[stage];
        return (
          <div key={stage}
            className={`flex w-72 shrink-0 snap-start flex-col rounded-2xl border bg-zinc-100/60 p-2.5 transition dark:bg-zinc-900/40 ${over === stage ? "border-accent-400 bg-accent-50/60 dark:bg-accent-500/10" : "border-transparent"}`}
            onDragOver={(e) => { e.preventDefault(); setOver(stage); }} onDragLeave={() => setOver(null)}
            onDrop={(e) => drop(stage, e.dataTransfer.getData("text/plain"))}>
            <div className="mb-3 flex items-center gap-2 px-1.5 pt-1">
              <span className={`h-2.5 w-2.5 rounded-full ${style.dot}`} />
              <span className="text-sm font-semibold">{STAGE_LABEL[stage]}</span>
              <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-500 shadow-card dark:bg-zinc-800">{list.length}</span>
            </div>
            <div className="flex min-h-28 flex-col gap-2">
              {list.length === 0 && <div className="grid h-20 place-items-center rounded-xl border-2 border-dashed border-zinc-200 text-xs text-zinc-400 dark:border-zinc-800">Drop here</div>}
              {list.map((c) => (
                <Link key={c.id} href={`/applications?open=${c.id}`} scroll={false} draggable
                  onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
                  className="card group cursor-grab p-3 transition hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing"
                  style={{ borderLeft: `3px solid ${style.hex}` }}>
                  <div className="flex items-center gap-2.5">
                    <Avatar name={c.company} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{c.company}</p>
                      <p className="muted truncate text-xs">{c.title}</p>
                    </div>
                  </div>
                  <p className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                    <span className="truncate">{c.location ?? ""}</span><span className="shrink-0">{timeAgo(c.lastSignalAt)}</span>
                  </p>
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
  const toast = useToast();
  return (
    <select className="input w-auto rounded-lg py-1 pl-2 pr-7 text-xs font-medium" value={stage} disabled={pending}
      onChange={(e) => { const s = e.target.value as Stage; start(async () => { await setStageAction(id, s); toast({ title: `Moved to ${STAGE_LABEL[s]}`, tone: "success" }); }); }}>
      {BOARD_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
    </select>
  );
}
