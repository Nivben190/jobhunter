import { and, desc, eq, isNotNull, isNull, notInArray, type SQL } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { ActionButton } from "@/components/action-button";
import { ActionForm, Submit } from "@/components/form";
import { IconSpark } from "@/components/icons";
import { JobsExplorer, type ExplorerJob } from "@/components/jobs-explorer";
import { detectWorkplace, extractSkills } from "@/domain/skills";
import { timeAgo } from "@/components/stage";
import { Avatar, Badge, PageHeader, Section } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { annotateJobs } from "@/server/scoring";
import { addWatchedAction, removeWatchedAction, rescoreNowAction, syncWatchedAction } from "../actions";

export const metadata = { title: "Jobs" };

export default async function JobsPage({ searchParams }: { searchParams: Promise<{ tab?: string; open?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const { tab = "all", open } = await searchParams;
  const { jobs, companies, applications, jobSources, watchedCompanies } = schema;

  const applied = db.select({ id: applications.jobId }).from(applications).where(eq(applications.userId, user.id));
  // Closed jobs ("No longer accepting applications" / gone from the careers board) are never shown.
  const filters: SQL[] = [eq(jobs.userId, user.id), notInArray(jobs.id, applied), isNull(jobs.closedAt)];
  if (tab === "saved") filters.push(isNotNull(jobs.savedAt));
  else filters.push(isNull(jobs.dismissedAt));
  const rows = await db
    .select({ id: jobs.id, title: jobs.title, location: jobs.location, url: jobs.url, score: jobs.matchScore, reason: jobs.matchReason,
      firstSeenAt: jobs.firstSeenAt, postedAt: jobs.postedAt, savedAt: jobs.savedAt, applicants: jobs.applicants, workplace: jobs.workplace,
      description: jobs.description, companyId: companies.id, company: companies.name, source: jobSources.source })
    .from(jobs).innerJoin(companies, eq(companies.id, jobs.companyId)).leftJoin(jobSources, eq(jobSources.jobId, jobs.id))
    .where(and(...filters)).orderBy(desc(jobs.firstSeenAt)).limit(400);
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()];
  const annotated = await annotateJobs(db, user.id, unique);
  const explorerJobs: ExplorerJob[] = annotated.map(({ description, ...j }) => ({
    ...j, firstSeenAt: j.firstSeenAt.toISOString(), postedAt: j.postedAt?.toISOString() ?? null, savedAt: j.savedAt?.toISOString() ?? null,
    workplace: j.workplace ?? detectWorkplace(j.location, description), skills: extractSkills(j.title, description),
  }));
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
          actions={<>
            {unscored > 0 && (
              <ActionForm action={rescoreNowAction} className="flex items-center" inlineOk={false}>
                <Submit className="btn-secondary"><IconSpark className="h-4 w-4 text-accent-500" />Score {Math.min(unscored, 16)} now</Submit>
              </ActionForm>
            )}
            <div className="flex rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-card dark:border-zinc-800 dark:bg-zinc-900">{tabLink("all", "All")}{tabLink("saved", "Saved")}</div>
          </>}
        />
        <JobsExplorer jobs={explorerJobs} highlight={open} />
      </div>

      <Section title="Watched Companies" className="scroll-mt-24" action={<span className="muted text-xs">Greenhouse · Lever · Ashby · Comeet · Workable · SmartRecruiters · Recruitee</span>}>
        <div id="watched" className="card mb-4 p-5">
          <p className="muted mb-3 text-sm">Checked every few hours. A new job from any source at or above your Hot Match score (Settings → Alerts) sends an instant Alert.</p>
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
