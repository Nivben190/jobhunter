import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { Board, StageSelect } from "@/components/board";
import { IconPlus } from "@/components/icons";
import { StageBadge, timeAgo } from "@/components/stage";
import { getDb } from "@/db";
import { requireUser } from "@/server/auth";
import { listApplications } from "@/server/tracking";
import { addApplicationAction } from "../actions";
import { ApplicationPanel } from "./panel";

export const metadata = { title: "Applications" };

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ view?: string; open?: string; q?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const { view, open, q } = await searchParams;
  let apps = await listApplications(db, user.id);
  if (q) {
    const s = q.toLowerCase();
    apps = apps.filter((a) => a.company.toLowerCase().includes(s) || a.title.toLowerCase().includes(s));
  }
  const table = view === "table";
  const qs = (o: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ view, q, ...o }).filter(([, v]) => v) as [string, string][]);
    return `/applications${p.size ? `?${p}` : ""}`;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="h1 mr-auto">Applications <span className="text-base font-normal text-zinc-400">{apps.length}</span></h1>
        <form className="w-48"><input name="q" defaultValue={q} placeholder="Search…" className="input py-1.5" />{view && <input type="hidden" name="view" value={view} />}</form>
        <div className="flex rounded-lg border border-zinc-300 p-0.5 text-sm dark:border-zinc-700">
          <Link href={qs({ view: undefined })} className={`rounded-md px-3 py-1 ${!table ? "bg-zinc-100 font-medium dark:bg-zinc-800" : "muted"}`}>Board</Link>
          <Link href={qs({ view: "table" })} className={`rounded-md px-3 py-1 ${table ? "bg-zinc-100 font-medium dark:bg-zinc-800" : "muted"}`}>Table</Link>
        </div>
        <details className="relative">
          <summary className="btn-primary cursor-pointer list-none"><IconPlus className="h-4 w-4" />Add</summary>
          <div className="card absolute right-0 z-30 mt-2 w-80 p-4 shadow-lg">
            <ActionForm action={addApplicationAction} className="space-y-3">
              <Field label="Company" name="company" required />
              <Field label="Role" name="title" required />
              <Field label="Job link (optional)" name="url" type="url" />
              <Field label="Location (optional)" name="location" />
              <Submit>Add Application</Submit>
            </ActionForm>
          </div>
        </details>
      </div>

      {apps.length === 0 && !q ? (
        <div className="card muted p-10 text-center text-sm">
          No Applications yet. Connect Gmail in <Link href="/settings#connections" className="text-accent-600 hover:underline">Settings</Link> and they'll appear on their own, or add one manually.
        </div>
      ) : table ? (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 text-left text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800">
              <tr><th className="px-4 py-2.5">Company</th><th className="px-4 py-2.5">Role</th><th className="px-4 py-2.5">Stage</th><th className="px-4 py-2.5">Source</th><th className="px-4 py-2.5">Applied</th><th className="px-4 py-2.5">Last update</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {apps.map((a) => (
                <tr key={a.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td className="px-4 py-2.5 font-medium"><Link href={qs({ open: a.id })} scroll={false} className="hover:underline">{a.company}</Link></td>
                  <td className="px-4 py-2.5">{a.title}</td>
                  <td className="px-4 py-2.5"><StageSelect id={a.id} stage={a.stage} /></td>
                  <td className="muted px-4 py-2.5 capitalize">{a.source}</td>
                  <td className="muted px-4 py-2.5">{a.appliedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</td>
                  <td className="muted px-4 py-2.5">{timeAgo(a.lastSignalAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Board cards={apps.map((a) => ({ id: a.id, stage: a.stage, title: a.title, company: a.company, location: a.location, lastSignalAt: a.lastSignalAt.toISOString() }))} />
      )}

      {open && <ApplicationPanel userId={user.id} userName={user.name} applicationId={open} closeHref={qs({ open: undefined })} />}
      {!table && apps.length > 0 && <p className="muted text-xs">Drag cards between columns to change Stage. <StageBadge stage="ghosted" /> after {user.ghostedDays} days of silence.</p>}
    </div>
  );
}
