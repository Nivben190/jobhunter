"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { refreshFeedAction } from "@/app/(app)/actions";
import { Spinner } from "./action-button";
import { IconJobs, IconSearch, IconX } from "./icons";
import { JobCard, type JobCardData } from "./job-card";
import { useToast } from "./toast";
import { EmptyState } from "./ui";

export type ExplorerJob = JobCardData & { postedAt: string | null; applicants: number | null; workplace: string | null; skills: string[] };

type Filters = { q: string; posted: string; min: number; skills: string[]; workplace: string; source: string; maxApplicants: number; sort: string };
const DEFAULTS: Filters = { q: "", posted: "any", min: 0, skills: [], workplace: "any", source: "any", maxApplicants: 0, sort: "match" };
const KEY = "jobs-filters-v1";
const DIRECT = new Set(["greenhouse", "lever", "ashby", "comeet"]);

const POSTED: [string, string][] = [["any", "Any time"], ["1", "Past 24h"], ["3", "Past 3 days"], ["7", "Past week"], ["30", "Past month"]];

/** Instant, client-side filtering over the User's Jobs (no reloads); filters are remembered. */
export function JobsExplorer({ jobs, highlight }: { jobs: ExplorerJob[]; highlight?: string }) {
  const [f, setF] = useState<Filters>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();

  useEffect(() => {
    try { const s = localStorage.getItem(KEY); if (s) setF({ ...DEFAULTS, ...JSON.parse(s) }); } catch { /* ignore */ }
    setLoaded(true);
  }, []);
  useEffect(() => { if (loaded) localStorage.setItem(KEY, JSON.stringify(f)); }, [f, loaded]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((p) => ({ ...p, [k]: v }));

  const skillCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const j of jobs) for (const s of j.skills) m.set(s, (m.get(s) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
  }, [jobs]);

  const list = useMemo(() => {
    const q = f.q.trim().toLowerCase();
    const cutoff = f.posted === "any" ? 0 : Date.now() - Number(f.posted) * 86400_000;
    const out = jobs.filter((j) => {
      if (q && !`${j.title} ${j.company} ${j.location ?? ""} ${j.skills.join(" ")}`.toLowerCase().includes(q)) return false;
      if (cutoff && new Date(j.postedAt ?? j.firstSeenAt).getTime() < cutoff) return false;
      if (f.min && (j.score ?? 0) < f.min) return false;
      if (f.skills.length && !f.skills.every((s) => j.skills.includes(s))) return false;
      if (f.workplace !== "any" && j.workplace !== f.workplace) return false;
      if (f.source === "linkedin" && j.source !== "linkedin") return false;
      if (f.source === "careers" && !DIRECT.has(j.source ?? "")) return false;
      if (f.source === "email" && j.source !== "email") return false;
      if (f.maxApplicants && (j.applicants == null || j.applicants > f.maxApplicants)) return false;
      return true;
    });
    const posted = (j: ExplorerJob) => new Date(j.postedAt ?? j.firstSeenAt).getTime();
    out.sort((a, b) =>
      a.id === highlight ? -1 : b.id === highlight ? 1
        : f.sort === "newest" ? posted(b) - posted(a)
        : f.sort === "applicants" ? (a.applicants ?? 1e9) - (b.applicants ?? 1e9)
        : (b.score ?? -1) - (a.score ?? -1) || posted(b) - posted(a));
    return out;
  }, [jobs, f, highlight]);

  const active = JSON.stringify({ ...f, sort: "" }) !== JSON.stringify({ ...DEFAULTS, sort: "" });

  const refreshFeed = () => start(async () => {
    window.postMessage({ type: "JOBHUNT_SYNC_REQUEST" }, window.location.origin); // the extension (if installed) re-syncs LinkedIn & MyGreenhouse
    const r = await refreshFeedAction();
    toast({ title: r.error ?? "Feed refreshed", body: r.ok ?? null, tone: r.error ? "error" : "success" });
  });

  return (
    <div>
      <div className="card mb-5 space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input value={f.q} onChange={(e) => set("q", e.target.value)} placeholder="Search title, company, location, skill…" className="input pl-9" />
          </div>
          <Select value={f.posted} onChange={(v) => set("posted", v)} options={POSTED} />
          <Select value={String(f.min)} onChange={(v) => set("min", Number(v))} options={[["0", "Any match"], ["60", "60+ match"], ["75", "75+ match"], ["90", "90+ match"]]} />
          <Select value={f.workplace} onChange={(v) => set("workplace", v)} options={[["any", "Any workplace"], ["Remote", "Remote"], ["Hybrid", "Hybrid"], ["On-site", "On-site"]]} />
          <Select value={String(f.maxApplicants)} onChange={(v) => set("maxApplicants", Number(v))} options={[["0", "Any applicants"], ["25", "< 25 applicants"], ["50", "< 50 applicants"], ["100", "< 100 applicants"]]} />
          <Select value={f.source} onChange={(v) => set("source", v)} options={[["any", "All sources"], ["linkedin", "LinkedIn"], ["careers", "Careers pages"], ["email", "Email alerts"]]} />
          <button onClick={refreshFeed} disabled={pending} className="btn-primary" title="Check every careers board, new mail, and re-sync LinkedIn via the extension">
            {pending ? <Spinner /> : "↻"} Get latest jobs
          </button>
        </div>
        {skillCounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="muted mr-1 text-xs">Requires:</span>
            {skillCounts.map(([s, n]) => {
              const on = f.skills.includes(s);
              return (
                <button key={s} onClick={() => set("skills", on ? f.skills.filter((x) => x !== s) : [...f.skills, s])}
                  className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${on
                    ? "border-accent-500 bg-accent-600 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:border-accent-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"}`}>
                  {s} <span className={on ? "text-white/70" : "text-zinc-400"}>{n}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="muted"><b className="text-zinc-900 dark:text-zinc-100">{list.length}</b> of {jobs.length} jobs</span>
          {active && <button onClick={() => setF({ ...DEFAULTS, sort: f.sort })} className="inline-flex items-center gap-1 text-accent-600 hover:underline dark:text-accent-400"><IconX className="h-3.5 w-3.5" />Clear filters</button>}
          <span className="ml-auto flex items-center gap-2"><span className="muted text-xs">Sort</span>
            <Select value={f.sort} onChange={(v) => set("sort", v)} options={[["match", "Best match"], ["newest", "Newest posted"], ["applicants", "Fewest applicants"]]} small />
          </span>
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={<IconJobs className="h-6 w-6" />} title={jobs.length ? "No jobs match these filters" : "No jobs yet"}
          body={jobs.length ? "Try removing a filter." : "Press “Get latest jobs”, sync the extension, or watch a few companies below."}
          action={jobs.length ? <button className="btn-secondary" onClick={() => setF(DEFAULTS)}>Clear filters</button> : undefined} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((j) => <JobCard key={j.id} job={j} highlight={j.id === highlight} />)}</div>
      )}
    </div>
  );
}

function Select({ value, onChange, options, small = false }: { value: string; onChange: (v: string) => void; options: [string, string][]; small?: boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`input w-auto ${small ? "py-1 text-xs" : ""}`}>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
