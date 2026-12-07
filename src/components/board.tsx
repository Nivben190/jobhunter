"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setStageAction } from "@/app/(app)/actions";
import type { Stage } from "@/db/schema";
import { BOARD_STAGES, STAGE_LABEL } from "@/domain/stages";
import { IconChevron } from "./icons";
import { STAGE_STYLE, timeAgo } from "./stage";
import { useToast } from "./toast";
import { Avatar } from "./ui";

export type BoardCard = { id: string; stage: Stage; title: string; company: string; lastSignalAt: string; location: string | null };

const OPEN: Stage[] = ["applied", "viewed", "interviewing", "offer"];
const CLOSED: Stage[] = ["hired", "rejected", "ghosted", "withdrawn"];

/** Whole pipeline on one screen: 4 active columns + a compact "Closed" column (each closed Stage is still a drop target). */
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
  const dropProps = (stage: Stage) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(stage); },
    onDragLeave: () => setOver((o) => (o === stage ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); drop(stage, e.dataTransfer.getData("text/plain")); },
  });
  const closedCount = optimistic.filter((c) => CLOSED.includes(c.stage)).length;

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8 lg:mx-0 lg:overflow-visible lg:px-0">
      <div className="grid min-w-[1000px] grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.15fr)] gap-3 lg:min-w-0">
        {OPEN.map((stage) => {
          const list = optimistic.filter((c) => c.stage === stage);
          return (
            <div key={stage} {...dropProps(stage)}
              className={`flex min-w-0 flex-col rounded-2xl border bg-zinc-100/60 p-2.5 transition dark:bg-zinc-900/40 ${over === stage ? "border-accent-400 bg-accent-50/60 dark:bg-accent-500/10" : "border-transparent"}`}>
              <ColumnHeader stage={stage} count={list.length} />
              <div className="flex min-h-28 flex-col gap-2">
                {list.length === 0 && <div className="grid h-20 place-items-center rounded-xl border-2 border-dashed border-zinc-200 text-xs text-zinc-400 dark:border-zinc-800">Drop here</div>}
                {list.map((c) => <Card key={c.id} c={c} />)}
              </div>
            </div>
          );
        })}

        <div className="flex min-w-0 flex-col rounded-2xl border border-transparent bg-zinc-100/40 p-2.5 dark:bg-zinc-900/30">
          <div className="mb-3 flex items-center gap-2 px-1.5 pt-1">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-400" />
            <span className="text-sm font-semibold">Closed</span>
            <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-500 shadow-card dark:bg-zinc-800">{closedCount}</span>
          </div>
          <div className="flex flex-col gap-2">
            {CLOSED.map((stage) => (
              <ClosedGroup key={stage} stage={stage} cards={optimistic.filter((c) => c.stage === stage)} over={over === stage} dropProps={dropProps(stage)} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function ColumnHeader({ stage, count }: { stage: Stage; count: number }) {
  return (
    <div className="mb-3 flex items-center gap-2 px-1.5 pt-1">
      <span className={`h-2.5 w-2.5 rounded-full ${STAGE_STYLE[stage].dot}`} />
      <span className="truncate text-sm font-semibold">{STAGE_LABEL[stage]}</span>
      <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-500 shadow-card dark:bg-zinc-800">{count}</span>
    </div>
  );
}

function ClosedGroup({ stage, cards, over, dropProps }: { stage: Stage; cards: BoardCard[]; over: boolean; dropProps: Record<string, unknown> }) {
  const [open, setOpen] = useState(stage === "hired" || cards.length <= 3);
  return (
    <div {...dropProps} className={`rounded-xl border bg-white/70 transition dark:bg-zinc-900/60 ${over ? "border-accent-400 ring-2 ring-accent-400/30" : "border-zinc-200/70 dark:border-zinc-800"}`}>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-sm">
        <span className={`h-2 w-2 rounded-full ${STAGE_STYLE[stage].dot}`} />
        <span className="font-medium">{STAGE_LABEL[stage]}</span>
        <span className="muted ml-auto text-xs tabular-nums">{cards.length}</span>
        {cards.length > 0 && <IconChevron className={`h-3.5 w-3.5 text-zinc-400 transition ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && cards.length > 0 && (
        <div className="flex flex-col gap-1.5 px-2 pb-2">
          {cards.map((c) => (
            <Link key={c.id} href={`/applications?open=${c.id}`} scroll={false} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
              className="flex cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <Avatar name={c.company} size="sm" />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.company}</span><span className="muted block truncate text-xs">{c.title}</span></span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function Card({ c }: { c: BoardCard }) {
  return (
    <Link href={`/applications?open=${c.id}`} scroll={false} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", c.id)}
      className="card group cursor-grab p-3 transition hover:-translate-y-0.5 hover:shadow-lift active:cursor-grabbing"
      style={{ borderLeft: `3px solid ${STAGE_STYLE[c.stage].hex}` }}>
      <div className="flex items-center gap-2.5">
        <Avatar name={c.company} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{c.company}</p>
          <p className="muted truncate text-xs">{c.title}</p>
        </div>
      </div>
      <p className="mt-2 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="truncate">{c.location ?? ""}</span><span className="shrink-0">{timeAgo(c.lastSignalAt)}</span>
      </p>
    </Link>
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
