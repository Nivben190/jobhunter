import { getDb } from "@/db";
import { requireUser } from "@/server/auth";
import { computeInsights } from "@/server/insights";
import { EmptyState, Kpi, PageHeader } from "@/components/ui";
import { IconInsights } from "@/components/icons";

export const metadata = { title: "Insights" };

const pct = (x: number) => `${Math.round(x * 100)}%`;
const SOURCE_LABEL: Record<string, string> = {
  linkedin: "LinkedIn", email: "Direct (company email)", greenhouse: "Greenhouse", lever: "Lever", ashby: "Ashby", comeet: "Comeet", workable: "Workable", smartrecruiters: "SmartRecruiters", recruitee: "Recruitee", extension: "Extension", manual: "Added manually",
};

export default async function InsightsPage() {
  const user = await requireUser();
  const data = await computeInsights(await getDb(), user.id);

  if (data.total === 0) {
    return (
      <div>
        <PageHeader title="Insights" subtitle="What's working in your search" />
        <EmptyState icon={<IconInsights className="h-6 w-6" />} title="Not enough data yet" body="Insights appear once you have a few Applications." />
      </div>
    );
  }
  const maxWeek = Math.max(1, ...data.weeks.map((w) => w.applied));

  return (
    <div className="space-y-6">
      <PageHeader title="Insights" subtitle="What's working in your search — funnel, response rates and pace" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi accent label="Applications" value={data.total} hint={`${data.active} still active`} />
        <Kpi label="Response rate" value={pct(data.responseRate)} hint="any reply, view or decision" />
        <Kpi label="Interview rate" value={pct(data.interviewRate)} hint="reached an interview" />
        <Kpi label="Median first reply" value={data.medianDays == null ? "—" : `${data.medianDays.toFixed(1)}d`} hint="after applying" />
      </div>

      <section className="card p-5">
        <h2 className="h2 mb-1">Funnel</h2>
        <p className="muted mb-4 text-xs">How many Applications reached each Stage.</p>
        <div className="space-y-2">
          {data.funnel.map((f) => (
            <Bar key={f.label} label={f.label} value={f.value} max={data.total} right={`${f.value} · ${pct(f.value / data.total)}`} />
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <RateTable title="What's working — by Source" rows={data.bySource.map((r) => ({ ...r, key: SOURCE_LABEL[r.key] ?? r.key }))} />
        <RateTable title="By role" rows={data.byTitle} />
      </div>

      <section className="card p-5">
        <h2 className="h2 mb-4">Applications per week</h2>
        <div className="flex h-40 items-end gap-1.5" role="img" aria-label="Applications per week, last 12 weeks">
          {data.weeks.map((w) => (
            <div key={w.start.toISOString()} className="group relative flex h-full flex-1 flex-col justify-end">
              <span className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] text-white group-hover:block dark:bg-zinc-100 dark:text-zinc-900">
                {w.applied} · week of {w.start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
              </span>
              <div className="rounded-t-[4px] bg-accent-500 transition group-hover:bg-accent-600" style={{ height: `${(w.applied / maxWeek) * 100}%`, minHeight: w.applied ? 2 : 0 }} />
            </div>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] text-zinc-400">
          <span>{data.weeks[0].start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span><span>This week</span>
        </div>
      </section>
    </div>
  );
}


function Bar({ label, value, max, right }: { label: string; value: number; max: number; right: string }) {
  return (
    <div className="group flex items-center gap-3 text-sm" title={`${label}: ${right}`}>
      <span className="w-28 shrink-0 text-zinc-600 dark:text-zinc-300">{label}</span>
      <div className="h-5 flex-1 rounded-[4px] bg-zinc-100 dark:bg-zinc-800">
        <div className="h-full rounded-[4px] bg-linear-to-r from-accent-500 to-violet-500 transition group-hover:opacity-90" style={{ width: `${max ? (value / max) * 100 : 0}%` }} />
      </div>
      <span className="w-24 shrink-0 text-right tabular-nums text-zinc-600 dark:text-zinc-300">{right}</span>
    </div>
  );
}

function RateTable({ title, rows }: { title: string; rows: { key: string; total: number; responded: number; interviews: number }[] }) {
  return (
    <section className="card p-5">
      <h2 className="h2 mb-3">{title}</h2>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-zinc-500"><tr><th className="pb-2 font-medium" /><th className="pb-2 text-right font-medium">Applied</th><th className="pb-2 text-right font-medium">Response</th><th className="pb-2 text-right font-medium">Interview</th></tr></thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r) => (
            <tr key={r.key}>
              <td className="py-2 capitalize">{r.key}</td>
              <td className="py-2 text-right tabular-nums">{r.total}</td>
              <td className="py-2 text-right tabular-nums">{pct(r.responded / r.total)}</td>
              <td className="py-2 text-right tabular-nums">{pct(r.interviews / r.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
