"use client";

import { useState, useTransition } from "react";
import { dismissJobAction, markAppliedAction, saveJobAction } from "@/app/(app)/actions";
import { IconBookmark, IconExternal, IconUsers, IconX } from "./icons";
import { ScoreBadge, timeAgo } from "./stage";

export type JobCardData = {
  id: string; title: string; company: string; location: string | null; url: string | null; score: number | null; reason: string | null;
  firstSeenAt: Date | string; savedAt: Date | string | null; recentlyRejected: boolean; contactCount: number; source?: string | null;
};

/** "Apply ↗" opens the job's own page; on return we ask once and track it (ADR 0001: never auto-submit). */
export function JobCard({ job }: { job: JobCardData }) {
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(false);
  const [pending, start] = useTransition();
  if (gone) return null;

  const apply = () => {
    if (job.url) window.open(job.url, "_blank", "noopener");
    setAsking(true);
  };

  return (
    <div className="card flex flex-col gap-3 p-4 transition hover:shadow-sm">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-zinc-100 text-sm font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
          {job.company.slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{job.title}</p>
          <p className="muted truncate text-sm">{job.company}{job.location ? ` · ${job.location}` : ""}</p>
        </div>
        <ScoreBadge score={job.score} />
      </div>
      {job.reason && <p className="text-sm text-zinc-600 dark:text-zinc-300">{job.reason}</p>}
      <div className="flex flex-wrap gap-1.5 text-xs">
        {job.contactCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-accent-50 px-1.5 py-0.5 text-accent-700 dark:bg-accent-500/10 dark:text-accent-100">
            <IconUsers className="h-3.5 w-3.5" />You know {job.contactCount} {job.contactCount === 1 ? "person" : "people"} here
          </span>
        )}
        {job.recentlyRejected && <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">Rejected you recently</span>}
        {job.source && <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">{job.source === "greenhouse" || job.source === "lever" || job.source === "ashby" || job.source === "comeet" ? "Direct from careers page" : job.source}</span>}
        <span className="text-zinc-400">{timeAgo(job.firstSeenAt)}</span>
      </div>
      {asking ? (
        <div className="flex items-center gap-2 rounded-lg bg-accent-50 p-2 text-sm dark:bg-accent-500/10">
          <span className="flex-1">Did you apply?</span>
          <button className="btn-primary btn-sm" disabled={pending} onClick={() => start(async () => { await markAppliedAction(job.id); setGone(true); })}>Yes, track it</button>
          <button className="btn-ghost btn-sm" onClick={() => setAsking(false)}>Not yet</button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button className="btn-primary btn-sm flex-1" onClick={apply}>Apply <IconExternal className="h-3.5 w-3.5" /></button>
          <button className="btn-secondary btn-sm" disabled={pending} title={job.savedAt ? "Unsave" : "Save"}
            onClick={() => start(() => saveJobAction(job.id, !job.savedAt))}>
            <IconBookmark className={`h-3.5 w-3.5 ${job.savedAt ? "fill-current" : ""}`} />{job.savedAt ? "Saved" : "Save"}
          </button>
          <button className="btn-ghost btn-sm" disabled={pending} title="Dismiss — never show again"
            onClick={() => start(async () => { await dismissJobAction(job.id); setGone(true); })}>
            <IconX className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
