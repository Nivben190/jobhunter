import { and, desc, eq, ilike, isNotNull, isNull, notInArray, or, type SQL } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { ActionButton } from "@/components/action-button";
import { ActionForm, Submit } from "@/components/form";
import { IconJobs, IconSearch, IconSpark } from "@/components/icons";
import { JobCard } from "@/components/job-card";
import { timeAgo } from "@/components/stage";
import { Avatar, Badge, EmptyState, PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { annotateJobs } from "@/server/scoring";
import { addWatchedAction, removeWatchedAction, rescoreNowAction, syncWatchedAction } from "../actions";

export const metadata = { title: "Jobs" };

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; min?: string; open?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const { tab = "all", q, min, open } = await searchParams;
  const { jobs, companies, applications, jobSources, watchedCompanies } = schema;

  const applied = db.select({ id: applications.jobId }).from(applications).where(eq(applications.userId, user.id));
  const filters: SQL[] = [eq(jobs.userId, user.id), notInArray(jobs.id, applied)];
  if (tab === "saved") filters.push(isNotNull(jobs.savedAt));
  else filters.push(isNull(jobs.dismissedAt));
  if (q) filters.push(or(ilike(jobs.title, `%${q}%`), ilike(companies.name, `%${q}%`), ilike(jobs.location, `%${q}%`))!);
  const rows = await db
    .select({ id: jobs.id, title: jobs.title, location: jobs.location, url: jobs.url, score: jobs.matchScore, reason: jobs.matchReason,
      firstSeenAt: jobs.firstSeenAt, savedAt: jobs.savedAt, companyId: companies.id, company: companies.name, source: jobSources.source })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId)).leftJoin(jobSources, eq(jobSources.jobId, jobs.id))
    .where(and(...filters)).orderBy(desc(jobs.firstSeenAt)).limit(300);
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()].filter((r) => !min || (r.score ?? 0) >= Number(min));
  // Best matches first, unscored last; the job you came for (from an Alert) on top.
  unique.sort((a, b) => (a.id === open ? -1 : b.id === open ? 1 : (b.score ?? -1) - (a.score ?? -1)));
  const list = await annotateJobs(db, user.id, unique.slice(0, 120));
  const unscored = unique.filter((j) => j.score == null).length;

  const watched = await db.select({ w: watchedCompanies, company: companies.name }).from(watchedCompanies)
    .innerJoin(companies, eq(companies.id, watchedCompanies.companyId)).where(eq(watchedCompanies.userId, user.id)).orderBy(companies.name);
  const watchedIds = new Set(watched.map((x) => x.w.companyId));
  const appliedCompanies = await db.selectDistinct({ id: companies.id, name: companies.name }).from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId)).where(eq(applications.userId, user.id));
  const suggestions = appliedCompanies.filter((c) => !watchedIds.has(c.id)).slice(0, 8);

  const tabLink = (t: string, label: string) => (
    <Link href={`/jobs?tab=${t}`} className={`rounded-lg px-3 py-1 ${tab === t ? "bg-zinc-900 font-medium text-white dark:bg-white dark:text-zinc-900" : "muted"}`}>{label}</Link>
  );

  return (
    <div className="space-y-10">
      <div>
        <PageHeader
          title="Jobs"
          subtitle={`${unique.length} open jobs you haven't applied to${unscored ? ` · ${unscored} waiting for a Match Score` : ""}`}
          actions={<div className="flex rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-card dark:border-zinc-800 dark:bg-zinc-900">{tabLink("all", "All")}{tabLink("saved", "Saved")}</div>}
        />

        <div className="mb-5 flex flex-wrap items-center gap-2">
          <form className="flex flex-1 flex-wrap gap-2">
            <input type="hidden" name="tab" value={tab} />
            <div className="relative min-w-56 max-w-md flex-1">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <input name="q" defaultValue={q} placeholder="Title, company, location…" className="input pl-9" />
            </div>
            <select name="min" defaultValue={min ?? ""} className="input w-auto">
              <option value="">Any score</option><option value="60">60+</option><option value="75">75+</option><option value="90">90+</option>
            </select>
            <button className="btn-secondary">Filter</button>
          </form>
          {unscored > 0 && (
            <ActionForm action={rescoreNowAction} className="flex items-center" inlineOk={false}>
              <Submit className="btn-secondary"><IconSpark className="h-4 w-4 text-accent-500" />Score {Math.min(unscored, 16)} now</Submit>
            </ActionForm>
          )}
        </div>

        {list.length === 0 ? (
          <EmptyState icon={<IconJobs className="h-6 w-6" />} title={tab === "saved" ? "No Saved Jobs" : "No jobs yet"}
            body={tab === "saved" ? "Use Save on any job card to keep it here." : "Jobs arrive from LinkedIn (sync the extension), job-alert emails, and the Watched Companies below."} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((j) => <JobCard key={j.id} job={j} highlight={j.id === open} />)}</div>
        )}
      </div>

      <Section title="Watched Companies" className="scroll-mt-24" action={<span className="muted text-xs">Greenhouse · Lever · Ashby · Comeet</span>}>
        <div id="watched" className="card mb-4 p-5">
          <p className="muted mb-3 text-sm">Checked every few hours. New jobs scoring 90+ trigger an instant Alert.</p>
          <ActionForm action={addWatchedAction} className="flex flex-wrap items-start gap-2" resetOnOk>
            <input name="name" placeholder="Company name (e.g. Wix)" className="input w-56" />
            <input name="input" placeholder="…or paste its careers page URL" className="input min-w-64 flex-1" />
            <Submit className="btn-primary">Watch</Submit>
          </ActionForm>
          {suggestions.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="muted text-xs">You applied to:</span>
              {suggestions.map((s) => (
                <ActionForm key={s.id} action={addWatchedAction} className="inline" inlineOk={false}>
                  <input type="hidden" name="name" value={s.name} />
                  <Submit className="chip cursor-pointer hover:border-accent-400 hover:text-accent-700">+ {s.name}</Submit>
                </ActionForm>
              ))}
            </div>
          )}
        </div>
        {watched.length > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {watched.map(({ w, company }) => (
              <div key={w.id} className="card flex items-center gap-3 p-4">
                <Avatar name={company} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-medium">{company} <Badge>{w.board}</Badge></p>
                  <p className={`truncate text-xs ${w.lastError ? "text-rose-600" : "muted"}`}>{w.lastError ? `Error: ${w.lastError}` : w.lastCheckedAt ? `Checked ${timeAgo(w.lastCheckedAt)}` : "Not checked yet"}</p>
                </div>
                <ActionButton action={syncWatchedAction.bind(null, w.id)} success="Checked" className="btn-ghost btn-sm">Check</ActionButton>
                <ActionButton action={removeWatchedAction.bind(null, w.id)} confirm="Remove?" success="No longer watching" className="btn-ghost btn-sm text-rose-600">✕</ActionButton>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
