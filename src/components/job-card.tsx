"use client";

import { useState, useTransition } from "react";
import { dismissJobAction, markAppliedAction, saveJobAction } from "@/app/(app)/actions";
import { isCareersBoard } from "@/domain/sources";
import { Spinner } from "./action-button";
import { ApplyKitDialog } from "./apply-kit";
import { IconBookmark, IconExternal, IconSpark, IconUsers, IconX } from "./icons";
import { ScoreBadge, timeAgo } from "./stage";
import { useToast } from "./toast";
import { Avatar } from "./ui";

export type JobCardData = {
  id: string; title: string; company: string; location: string | null; url: string | null; score: number | null; reason: string | null;
  firstSeenAt: Date | string; savedAt: Date | string | null; recentlyRejected: boolean; contactCount: number; source?: string | null;
  postedAt?: Date | string | null; applicants?: number | null; workplace?: string | null; skills?: string[];
};


/** "Apply ↗" opens the job's own page; on return we ask once and track it (ADR 0001: never auto-submit). */
export function JobCard({ job, highlight = false }: { job: JobCardData; highlight?: boolean }) {
  const [asking, setAsking] = useState(false);
  const [gone, setGone] = useState(false);
  const [saved, setSaved] = useState(!!job.savedAt);
  const [kitOpen, setKitOpen] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  if (gone) return null;

  const apply = () => {
    if (job.url) window.open(job.url, "_blank", "noopener");
    setAsking(true);
  };

  return (
    <div className={`card card-hover group flex animate-in flex-col gap-3 p-4 ${highlight ? "ring-2 ring-accent-400" : ""}`}>
      <div className="flex items-start gap-3">
        <Avatar name={job.company} />
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-medium leading-snug">{job.title}</p>
          <p className="muted truncate text-sm">{job.company}{job.location ? ` · ${job.location}` : ""}</p>
        </div>
        <ScoreBadge score={job.score} />
      </div>
      {(job.applicants != null || job.workplace) && (
        <p className="muted -mt-1 text-xs">
          {[job.applicants != null && `${job.applicants} applicant${job.applicants === 1 ? "" : "s"}`, job.workplace].filter(Boolean).join(" · ")}
        </p>
      )}
      {!!job.skills?.length && (
        <div className="-mt-1 flex flex-wrap gap-1">
          {job.skills.slice(0, 5).map((s) => <span key={s} className="rounded-md border border-zinc-200 px-1.5 py-0.5 text-[11px] text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">{s}</span>)}
        </div>
      )}
      {job.reason && <p className="rounded-xl bg-zinc-50 px-3 py-2 text-[13px] leading-relaxed text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-300">{job.reason}</p>}
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {job.contactCount > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2 py-0.5 font-medium text-accent-700 dark:bg-accent-500/15 dark:text-accent-200">
            <IconUsers className="h-3.5 w-3.5" />You know {job.contactCount} {job.contactCount === 1 ? "person" : "people"}
          </span>
        )}
        {job.recentlyRejected && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">Rejected you recently</span>}
        {job.source && <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-zinc-600 capitalize dark:bg-zinc-800 dark:text-zinc-400">{isCareersBoard(job.source) ? "Careers page" : job.source}</span>}
        {job.postedAt
          ? <span className="ml-auto text-zinc-500" title={`Found ${timeAgo(job.firstSeenAt)}`}>Posted {timeAgo(job.postedAt)}</span>
          : <span className="ml-auto text-zinc-400" title="Posting date unknown until you open the job on LinkedIn">found {timeAgo(job.firstSeenAt)}</span>}
      </div>
      {asking ? (
        <div className="flex animate-in items-center gap-2 rounded-xl bg-accent-50 p-2 text-sm dark:bg-accent-500/10">
          <span className="flex-1 pl-1 font-medium">Did you apply?</span>
          <button className="btn-primary btn-sm" disabled={pending}
            onClick={() => start(async () => { await markAppliedAction(job.id); toast({ title: `Tracking ${job.company} · ${job.title}`, tone: "success", href: "/applications" }); setGone(true); })}>
            {pending ? <Spinner /> : "Yes, track it"}
          </button>
          <button className="btn-ghost btn-sm" onClick={() => setAsking(false)}>Not yet</button>
        </div>
      ) : (
        <div className="mt-auto flex gap-2">
          <button className="btn-primary btn-sm flex-1" onClick={apply}>Apply <IconExternal className="h-3.5 w-3.5" /></button>
          <button className="btn-secondary btn-sm" onClick={() => setKitOpen(true)} title="Tailored cover letter, pitch and answers for this job">
            <IconSpark className="h-3.5 w-3.5 text-accent-500" />Kit
          </button>
          <button className={`btn-secondary btn-sm ${saved ? "!border-accent-300 !text-accent-700 dark:!text-accent-300" : ""}`} disabled={pending} title={saved ? "Unsave" : "Save"}
            onClick={() => start(async () => { await saveJobAction(job.id, !saved); setSaved(!saved); toast({ title: saved ? "Removed from Saved" : "Saved for later", tone: "success" }); })}>
            <IconBookmark className={`h-3.5 w-3.5 ${saved ? "fill-current" : ""}`} />{saved ? "Saved" : "Save"}
          </button>
          <button className="btn-ghost btn-sm" disabled={pending} title="Not interested — never show again"
            onClick={() => start(async () => { await dismissJobAction(job.id); toast({ title: "Dismissed — won't show again" }); setGone(true); })}>
            <IconX className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {kitOpen && <ApplyKitDialog jobId={job.id} title={job.title} company={job.company} onClose={() => setKitOpen(false)} />}
    </div>
  );
}
