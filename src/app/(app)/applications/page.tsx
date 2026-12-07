import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { Board, StageSelect } from "@/components/board";
import { IconBoard, IconPlus, IconSearch } from "@/components/icons";
import { timeAgo } from "@/components/stage";
import { Avatar, EmptyState, PageHeader } from "@/components/ui";
import { getDb } from "@/db";
import { requireUser } from "@/server/auth";
import { listApplications } from "@/server/tracking";
import { addApplicationAction } from "../actions";
import { ApplicationPanel } from "./panel";

export const metadata = { title: "Applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ view?: string; open?: string; q?: string; add?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const { view, open, q, add } = await searchParams;
  const all = await listApplications(db, user.id);
  const s = q?.toLowerCase();
  const apps = s ? all.filter((a) => a.company.toLowerCase().includes(s) || a.title.toLowerCase().includes(s)) : all;
  const table = view === "table";
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ view, q, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/applications${p.size ? `?${p}` : ""}`;
  };
  const activeCount = all.filter((a) => ["applied", "viewed", "interviewing", "offer"].includes(a.stage)).length;

  return (
    <div>
      <PageHeader
        title="Applications"
        subtitle={`${all.length} tracked · ${activeCount} active`}
        actions={<>
          <form className="relative">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input name="q" defaultValue={q} placeholder="Filter…" className="input w-44 py-2 pl-9" />
            {view && <input type="hidden" name="view" value={view} />}
          </form>
          <div className="flex rounded-xl border border-zinc-200 bg-white p-1 text-sm shadow-card dark:border-zinc-800 dark:bg-zinc-900">
            <Link href={qs({ view: undefined })} className={`rounded-lg px-3 py-1 ${!table ? "bg-zinc-900 font-medium text-white dark:bg-white dark:text-zinc-900" : "muted"}`}>Board</Link>
            <Link href={qs({ view: "table" })} className={`rounded-lg px-3 py-1 ${table ? "bg-zinc-900 font-medium text-white dark:bg-white dark:text-zinc-900" : "muted"}`}>Table</Link>
          </div>
          <details className="relative" open={add === "1"}>
            <summary className="btn-primary cursor-pointer list-none"><IconPlus className="h-4 w-4" />Add</summary>
            <div className="card absolute right-0 z-30 mt-2 w-80 animate-toast p-5 shadow-lift">
              <p className="h2 mb-3">Add an Application</p>
              <ActionForm action={addApplicationAction} className="space-y-3" resetOnOk>
                <Field label="Company" name="company" required autoFocus={add === "1"} />
                <Field label="Role" name="title" required />
                <Field label="Job link" name="url" type="url" placeholder="optional" />
                <Field label="Location" name="location" placeholder="optional" />
                <Submit>Add Application</Submit>
              </ActionForm>
            </div>
          </details>
        </>}
      />

      {all.length === 0 ? (
        <EmptyState icon={<IconBoard className="h-6 w-6" />} title="No Applications yet"
          body="Connect Gmail and pair the extension — Applications appear on their own as confirmation emails and LinkedIn updates arrive. Or add one manually."
          action={<Link href="/settings#connections" className="btn-primary">Connect your accounts</Link>} />
      ) : table ? (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <tr><th className="px-5 py-3 font-medium">Company</th><th className="px-5 py-3 font-medium">Role</th><th className="px-5 py-3 font-medium">Stage</th><th className="px-5 py-3 font-medium">Source</th><th className="px-5 py-3 font-medium">Applied</th><th className="px-5 py-3 font-medium">Last update</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {apps.map((a) => (
                <tr key={a.id} className="transition hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="px-5 py-3"><Link href={qs({ open: a.id })} scroll={false} className="flex items-center gap-2.5 font-medium hover:underline"><Avatar name={a.company} size="sm" />{a.company}</Link></td>
                  <td className="px-5 py-3">{a.title}</td>
                  <td className="px-5 py-3"><StageSelect id={a.id} stage={a.stage} /></td>
                  <td className="muted px-5 py-3 capitalize">{a.source}</td>
                  <td className="muted px-5 py-3">{a.appliedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                  <td className="muted px-5 py-3">{timeAgo(a.lastSignalAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {apps.length === 0 && <p className="muted p-8 text-center text-sm">Nothing matches “{q}”.</p>}
        </div>
      ) : (
        <>
          <Board cards={apps.map((a) => ({ id: a.id, stage: a.stage, title: a.title, company: a.company, location: a.location, lastSignalAt: a.lastSignalAt.toISOString() }))} />
          <p className="muted text-xs">Tip: drag cards between columns. Applications go Ghosted after {user.ghostedDays} silent days — any new email brings them back.</p>
        </>
      )}

      {open && <ApplicationPanel userId={user.id} userName={user.name} applicationId={open} closeHref={qs({ open: undefined })} />}
    </div>
  );
}
