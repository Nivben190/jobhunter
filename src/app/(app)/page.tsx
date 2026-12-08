import { and, desc, eq, gte, inArray, isNull } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import type { Stage } from "@/db/schema";
import { ActionButton } from "@/components/action-button";
import { CopyButton } from "@/components/copy-button";
import { IconAlert, IconCheck, IconClock, IconFlame, IconInbox, IconSpark, IconUndo } from "@/components/icons";
import { JobCard } from "@/components/job-card";
import { STAGE_STYLE, StageBadge, timeAgo } from "@/components/stage";
import { Avatar, EmptyState, Kpi, Section } from "@/components/ui";
import { STAGE_LABEL } from "@/domain/stages";
import { requireUser } from "@/server/auth";
import { getGmailConnection } from "@/server/gmail";
import { followUpDraft, pendingNudges } from "@/server/scheduler";
import { dailyPicks, getProfile } from "@/server/scoring";
import { needsReview } from "@/server/tracking";
import { nudgeDoneAction, resolveReviewAction, setHuntPausedAction, undoAction } from "./actions";

export const metadata = { title: "Today" };

export default async function TodayPage() {
  const user = await requireUser();
  const db = await getDb();
  const weekAgo = new Date(Date.now() - 7 * 86400_000);

  const [picks, nudges, review, gmail, profile, alerts, recent, apps, weekSignals, watched] = await Promise.all([
    dailyPicks(db, user.id),
    pendingNudges(db, user.id),
    needsReview(db, user.id),
    getGmailConnection(db, user.id),
    getProfile(db, user.id),
    db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, user.id),
      inArray(schema.notifications.kind, ["interview", "offer", "recruiter_outreach", "hot_job"]), gte(schema.notifications.createdAt, weekAgo)))
      .orderBy(desc(schema.notifications.createdAt)).limit(4),
    db.select().from(schema.activity).where(and(eq(schema.activity.userId, user.id), isNull(schema.activity.undoneAt)))
      .orderBy(desc(schema.activity.createdAt)).limit(6),
    db.select({ stage: schema.applications.stage, appliedAt: schema.applications.appliedAt }).from(schema.applications).where(eq(schema.applications.userId, user.id)),
    db.select({ kind: schema.signals.kind }).from(schema.signals).where(and(eq(schema.signals.userId, user.id), gte(schema.signals.occurredAt, weekAgo))),
    db.select({ id: schema.watchedCompanies.id }).from(schema.watchedCompanies).where(eq(schema.watchedCompanies.userId, user.id)).limit(1),
  ]);

  const weekApplied = apps.filter((a) => a.appliedAt >= weekAgo).length;
  const active = apps.filter((a) => ["applied", "viewed", "interviewing", "offer"].includes(a.stage)).length;
  const interviewing = apps.filter((a) => a.stage === "interviewing").length;
  const viewed = weekSignals.filter((s) => s.kind === "viewed").length;
  const pipeline = (["applied", "viewed", "interviewing", "offer"] as Stage[]).map((s) => ({ s, n: apps.filter((a) => a.stage === s).length }));
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: user.timezone }).format(new Date()));
  const greeting = hour < 5 ? "Working late" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const setup = [
    { done: !!gmail, label: "Connect Gmail", hint: "Applications and replies track themselves", href: "/settings#connections" },
    { done: !!profile?.cvText, label: "Add your CV & Search Profile", hint: "Powers Match Scores and Daily Picks", href: "/settings#profile" },
    { done: watched.length > 0, label: "Watch a few companies", hint: "Fresh jobs straight from careers pages", href: "/jobs#watched" },
  ];
  const setupLeft = setup.filter((s) => !s.done).length;

  return (
    <div className="space-y-8">
      <div className="animate-in">
        <p className="muted text-sm">{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: user.timezone })}</p>
        <h1 className="h1 mt-1">{greeting}, {user.name.split(" ")[0]} 👋</h1>
        <p className="muted mt-1 text-sm">
          {picks.length ? `${picks.length} fresh pick${picks.length === 1 ? "" : "s"} waiting` : "No new picks yet"}
          {review.length ? ` · ${review.length} to review` : ""}{nudges.length ? ` · ${nudges.length} to follow up` : ""}
        </p>
      </div>

      {user.huntPaused && (
        <div className="card flex flex-wrap items-center gap-3 border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-500/10">
          <p className="flex-1 text-sm">Your hunt is paused — no picks, nudges or digests. Congratulations! 🎉</p>
          <ActionButton action={setHuntPausedAction.bind(null, false)} success="Hunt resumed">Resume hunt</ActionButton>
        </div>
      )}

      <div className="grid animate-in grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi accent label="Active applications" value={active} hint={`${apps.length} tracked in total`} />
        <Kpi label="Applied this week" value={<>{weekApplied}<span className="text-base font-normal text-zinc-400"> / {user.weeklyGoal}</span></>}
          hint={<>
            <span className="mb-1 mt-1.5 block h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <span className="block h-full rounded-full bg-linear-to-r from-accent-500 to-violet-500" style={{ width: `${Math.min(100, (weekApplied / user.weeklyGoal) * 100)}%` }} />
            </span>
            {weekApplied >= user.weeklyGoal ? "Weekly goal reached 🎉" : `${user.weeklyGoal - weekApplied} to go this week`}
          </>} />
        <Kpi label="Viewed this week" value={viewed} hint="employers looking at you" />
        <Kpi label="Interviewing" value={interviewing} hint={interviewing ? "prep sheets ready to generate" : "next step to unlock"} />
      </div>

      {apps.length > 0 && (
        <Link href="/applications" className="card card-hover flex animate-in flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3.5 text-sm">
          <span className="font-medium">Pipeline</span>
          {pipeline.map(({ s, n }) => (
            <span key={s} className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${STAGE_STYLE[s].dot}`} />{STAGE_LABEL[s]} <b className="tabular-nums">{n}</b></span>
          ))}
          <span className="ml-auto text-accent-600 dark:text-accent-400">Open board →</span>
        </Link>
      )}

      {setupLeft > 0 && (
        <div className="card animate-in p-5">
          <div className="mb-3 flex items-center gap-3">
            <h2 className="h2">Finish setting up</h2>
            <span className="chip">{3 - setupLeft}/3 done</span>
            <div className="ml-auto h-1.5 w-32 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
              <div className="h-full rounded-full bg-linear-to-r from-accent-500 to-violet-500" style={{ width: `${((3 - setupLeft) / 3) * 100}%` }} />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {setup.map((s) => (
              <Link key={s.label} href={s.href} className={`flex items-start gap-3 rounded-xl border p-3 transition ${s.done ? "border-transparent bg-zinc-50 opacity-60 dark:bg-zinc-800/40" : "border-zinc-200 hover:border-accent-400 hover:bg-accent-50/40 dark:border-zinc-700 dark:hover:bg-accent-500/5"}`}>
                <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${s.done ? "bg-emerald-500 text-white" : "border-2 border-zinc-300 dark:border-zinc-600"}`}>{s.done && <IconCheck className="h-3 w-3" />}</span>
                <span><span className="block text-sm font-medium">{s.label}</span><span className="muted block text-xs">{s.hint}</span></span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-8">
          {!user.huntPaused && (
            <Section title="Daily Picks" icon={<IconSpark className="h-4 w-4" />} action={<Link href="/jobs" className="text-sm text-accent-600 hover:underline dark:text-accent-400">All jobs →</Link>}>
              {picks.length === 0 ? (
                <EmptyState icon={<IconSpark className="h-6 w-6" />} title="No picks yet"
                  body="Picks appear once jobs arrive (LinkedIn via the extension, alert emails, Watched Companies) and score 60+ against your Search Profile."
                  action={<Link href="/jobs" className="btn-secondary">Browse all jobs</Link>} />
              ) : (
                <div className="grid gap-3 xl:grid-cols-2">{picks.map((p) => <JobCard key={p.id} job={p} />)}</div>
              )}
            </Section>
          )}

          {recent.length > 0 && (
            <Section title="Activity" icon={<IconClock className="h-4 w-4" />}>
              <div className="card divide-y divide-zinc-100 dark:divide-zinc-800">
                {recent.map((a) => (
                  <div key={a.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-accent-400" />
                    <span className="min-w-0 flex-1 truncate">{a.description}</span>
                    <span className="shrink-0 text-xs text-zinc-400">{timeAgo(a.createdAt)}</span>
                    {a.undo.type !== "none" && (
                      <ActionButton action={undoAction.bind(null, a.id)} success="Undone" className="btn-ghost btn-sm" title="Undo this automatic change">
                        <IconUndo className="h-3.5 w-3.5" />Undo
                      </ActionButton>
                    )}
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>

        <aside className="space-y-8">
          {alerts.length > 0 && (
            <Section title="Alerts" icon={<IconFlame className="h-4 w-4" />}>
              <div className="space-y-2">
                {alerts.map((a) => (
                  <Link key={a.id} href={a.url ?? "/"} className="card card-hover flex items-start gap-3 border-amber-200/80 bg-linear-to-br from-amber-50 to-white p-3.5 dark:border-amber-500/20 dark:from-amber-500/10 dark:to-transparent">
                    <IconAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="min-w-0 flex-1"><p className="text-sm font-medium">{a.title}</p>{a.body && <p className="muted line-clamp-2 text-xs">{a.body}</p>}</div>
                    <span className="shrink-0 text-[11px] text-zinc-400">{timeAgo(a.createdAt)}</span>
                  </Link>
                ))}
              </div>
            </Section>
          )}

          <Section title={<>Needs Review {review.length > 0 && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">{review.length}</span>}</>} icon={<IconInbox className="h-4 w-4" />}>
            {review.length === 0 ? (
              <div className="card muted flex items-center gap-3 p-4 text-sm"><IconCheck className="h-4 w-4 text-emerald-500" />Nothing to review — every email found its Application.</div>
            ) : (
              <div className="space-y-2">
                {review.map((r) => (
                  <div key={r.id} className="card p-4">
                    <div className="flex items-start gap-3">
                      <Avatar name={r.companyName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{r.companyName}{r.roleTitle ? ` · ${r.roleTitle}` : ""}</p>
                        <p className="muted text-xs"><span className="capitalize">{r.kind.replace("_", " ")}</span> — {r.reviewReason}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {r.candidateApps.map((a) => (
                        <ActionButton key={a.id} action={resolveReviewAction.bind(null, r.id, a.id)} success={`Linked to ${a.title}`}>
                          {a.title} <StageBadge stage={a.stage} />
                        </ActionButton>
                      ))}
                      <ActionButton action={resolveReviewAction.bind(null, r.id, "new")} success="New Application created" className="btn-ghost btn-sm">+ New</ActionButton>
                      <ActionButton action={resolveReviewAction.bind(null, r.id, "dismiss")} success="Ignored" className="btn-ghost btn-sm">Ignore</ActionButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Section>

          {nudges.length > 0 && !user.huntPaused && (
            <Section title="Follow up" icon={<IconClock className="h-4 w-4" />}>
              <div className="space-y-2">
                {nudges.map((n) => (
                  <div key={n.id} className="card p-3.5">
                    <div className="flex items-center gap-3">
                      <Avatar name={n.company} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{n.company} · {n.title}</p>
                        <p className="muted text-xs">Silent since {timeAgo(n.lastSignalAt)}</p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex gap-2">
                      <CopyButton text={followUpDraft(n, user.name)} label="Copy follow-up" />
                      <ActionButton action={nudgeDoneAction.bind(null, n.id)} success="Nice — clock restarted" className="btn-ghost btn-sm">Sent ✓</ActionButton>
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </aside>
      </div>
    </div>
  );
}
