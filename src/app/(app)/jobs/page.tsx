import { and, desc, eq, ilike, isNotNull, isNull, notInArray, or, type SQL } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { ActionForm, Submit } from "@/components/form";
import { JobCard } from "@/components/job-card";
import { timeAgo } from "@/components/stage";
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
  // one row per Job even if it has several Sources
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()].filter((r) => !min || (r.score ?? 0) >= Number(min));
  if (open) unique.sort((a, b) => (a.id === open ? -1 : b.id === open ? 1 : 0));
  const list = await annotateJobs(db, user.id, unique.slice(0, 120));

  const watched = await db.select({ w: watchedCompanies, company: companies.name }).from(watchedCompanies)
    .innerJoin(companies, eq(companies.id, watchedCompanies.companyId)).where(eq(watchedCompanies.userId, user.id)).orderBy(companies.name);

  const watchedIds = new Set(watched.map((x) => x.w.companyId));
  const appliedCompanies = await db.selectDistinct({ id: companies.id, name: companies.name }).from(applications)
    .innerJoin(companies, eq(companies.id, applications.companyId)).where(eq(applications.userId, user.id));
  const suggestions = appliedCompanies.filter((c) => !watchedIds.has(c.id)).slice(0, 8);

  const tabLink =(t: string, label: string) => (
    <Link href={`/jobs?tab=${t}`} className={`rounded-md px-3 py-1 ${tab === t ? "bg-zinc-100 font-medium dark:bg-zinc-800" : "muted"}`}>{label}</Link>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1 mr-auto">Jobs</h1>
        <div className="flex rounded-lg border border-zinc-300 p-0.5 text-sm dark:border-zinc-700">{tabLink("all", "All")}{tabLink("saved", "Saved")}</div>
      </div>

      <div className="flex flex-wrap items-start gap-2">
        <form className="flex flex-1 flex-wrap gap-2">
          <input type="hidden" name="tab" value={tab} />
          <input name="q" defaultValue={q} placeholder="Search title, company, location…" className="input max-w-sm flex-1" />
          <select name="min" defaultValue={min ?? ""} className="input w-auto">
            <option value="">Any score</option><option value="60">60+</option><option value="75">75+</option><option value="90">90+</option>
          </select>
          <button className="btn-secondary">Filter</button>
        </form>
        <ActionForm action={rescoreNowAction} className="flex items-center gap-2"><Submit className="btn-ghost">Score new jobs now</Submit></ActionForm>
      </div>

      {list.length === 0 ? (
        <div className="card muted p-10 text-center text-sm">
          {tab === "saved" ? "No Saved Jobs. Use Save on any job card." : "No jobs yet. They arrive from LinkedIn job-alert emails, the extension, and Watched Companies below."}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map((j) => <JobCard key={j.id} job={j} />)}</div>
      )}

      <section id="watched" className="scroll-mt-20">
        <h2 className="h2 mb-1">Watched Companies</h2>
        <p className="muted mb-4 text-sm">Checked every few hours on their public Greenhouse, Lever, Ashby or Comeet board. New jobs scoring 90+ trigger an Alert.</p>
        <div className="card mb-4 p-4">
          <ActionForm action={addWatchedAction} className="flex flex-wrap items-start gap-2">
            <input name="name" placeholder="Company name" className="input w-48" />
            <input name="input" placeholder="Careers page URL (optional if the name works)" className="input min-w-64 flex-1" />
            <Submit className="btn-primary">Watch</Submit>
          </ActionForm>
        </div>
        {suggestions.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="muted">Suggested (you applied there):</span>
            {suggestions.map((s) => (
              <ActionForm key={s.id} action={addWatchedAction} className="inline">
                <input type="hidden" name="name" value={s.name} />
                <Submit className="btn-secondary btn-sm">+ {s.name}</Submit>
              </ActionForm>
            ))}
          </div>
        )}
        {watched.length > 0 && (
          <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
            {watched.map(({ w, company }) => (
              <div key={w.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="font-medium">{company}</span>
                <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-xs capitalize dark:bg-zinc-800">{w.board}</span>
                <span className={`flex-1 text-xs ${w.lastError ? "text-rose-600" : "muted"}`}>{w.lastError ? `Error: ${w.lastError}` : w.lastCheckedAt ? `Checked ${timeAgo(w.lastCheckedAt)}` : "Not checked yet"}</span>
                <form action={syncWatchedAction.bind(null, w.id)}><button className="btn-ghost btn-sm">Check now</button></form>
                <form action={removeWatchedAction.bind(null, w.id)}><button className="btn-ghost btn-sm text-rose-600">Remove</button></form>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
