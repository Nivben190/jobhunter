import { and, asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/db";
import { StageSelect } from "@/components/board";
import { ActionButton } from "@/components/action-button";
import { Avatar } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { IconExternal, IconMail, IconX } from "@/components/icons";
import { Markdown } from "@/components/markdown";
import { PrepButton } from "@/components/prep-button";
import { timeAgo } from "@/components/stage";
import { INTERVIEW_KIND_LABEL } from "@/server/prep";
import { referralDraft } from "@/server/referrals";
import {
  addContactAction, addInterviewAction, addNoteAction, deleteApplicationAction, deleteContactAction, deleteInterviewAction,
  deleteNoteAction, updateApplicationAction,
} from "../actions";

export async function ApplicationPanel({ userId, userName, applicationId, closeHref }: { userId: string; userName: string; applicationId: string; closeHref: string }) {
  const db = await getDb();
  const [row] = await db.select({ app: schema.applications, job: schema.jobs, company: schema.companies })
    .from(schema.applications).innerJoin(schema.jobs, eq(schema.jobs.id, schema.applications.jobId)).innerJoin(schema.companies, eq(schema.companies.id, schema.applications.companyId))
    .where(and(eq(schema.applications.id, applicationId), eq(schema.applications.userId, userId)));
  if (!row) return null;
  const { app, job, company } = row;

  const [timeline, interviews, people, notes] = await Promise.all([
    db.select({ signal: schema.signals, email: schema.jobEmails }).from(schema.signals)
      .leftJoin(schema.jobEmails, eq(schema.jobEmails.id, schema.signals.jobEmailId))
      .where(eq(schema.signals.applicationId, app.id)).orderBy(desc(schema.signals.occurredAt)),
    db.select().from(schema.interviews).where(eq(schema.interviews.applicationId, app.id)).orderBy(asc(schema.interviews.scheduledAt)),
    db.select().from(schema.contacts).where(and(eq(schema.contacts.userId, userId), eq(schema.contacts.companyId, company.id))),
    db.select().from(schema.notes).where(eq(schema.notes.applicationId, app.id)).orderBy(desc(schema.notes.createdAt)),
  ]);
  const connections = people.filter((p) => p.kind === "connection");
  const appContacts = people.filter((p) => p.kind !== "connection");

  return (
    <>
      <Link href={closeHref} scroll={false} className="fixed inset-0 z-40 bg-zinc-950/30 backdrop-blur-sm" aria-label="Close" />
      <aside className="fixed inset-y-0 right-0 z-50 w-full max-w-xl animate-toast overflow-y-auto border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        <div className="sticky top-0 z-10 flex items-start gap-4 border-b border-zinc-200 bg-white/90 px-6 py-5 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-950/90">
          <Avatar name={company.name} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="muted text-sm">{company.name}</p>
            <h2 className="text-lg font-semibold leading-snug">{job.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <StageSelect id={app.id} stage={app.stage} />
              <span className="muted">Applied {app.appliedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} via {app.source}</span>
              {job.url && <a href={job.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-600 hover:underline">Job page <IconExternal className="h-3 w-3" /></a>}
            </div>
          </div>
          <Link href={closeHref} scroll={false} className="btn-ghost p-2"><IconX /></Link>
        </div>

        <div className="space-y-7 px-6 py-5">
          <Section title="Timeline">
            {timeline.length === 0 && <p className="muted text-sm">No emails yet for this Application.</p>}
            <ol className="relative space-y-4 border-l border-zinc-200 pl-5 dark:border-zinc-800">
              {timeline.map(({ signal, email }) => (
                <li key={signal.id} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-accent-500 dark:border-zinc-900" />
                  <p className="text-sm"><span className="font-medium capitalize">{signal.kind.replace("_", " ")}</span> — {signal.summary}</p>
                  <p className="text-xs text-zinc-400">{signal.occurredAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })} · {signal.source}</p>
                  {email && (
                    <details className="mt-1.5 rounded-lg bg-zinc-50 p-2.5 text-sm dark:bg-zinc-800/50">
                      <summary className="flex cursor-pointer items-center gap-2 text-xs"><IconMail className="h-3.5 w-3.5" /><span className="truncate">{email.subject}</span></summary>
                      <p className="mt-2 text-xs text-zinc-500">From {email.fromName ? `${email.fromName} <${email.fromAddress}>` : email.fromAddress}</p>
                      <pre className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed">{email.body ?? email.snippet ?? "(trimmed after 12 months)"}</pre>
                      <a href={`https://mail.google.com/mail/u/0/#all/${email.threadId ?? email.gmailMessageId}`} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-accent-600 hover:underline">Open in Gmail <IconExternal className="h-3 w-3" /></a>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          </Section>

          <Section title="Interviews">
            <div className="space-y-3">
              {interviews.map((iv) => (
                <div key={iv.id} className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <p className="flex-1 text-sm font-medium">{INTERVIEW_KIND_LABEL[iv.kind]}{iv.scheduledAt ? ` · ${iv.scheduledAt.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}</p>
                    {iv.calendarEventId && <span className="text-xs text-emerald-600">In calendar</span>}
                    <form action={deleteInterviewAction.bind(null, iv.id)}><button className="btn-ghost btn-sm"><IconX className="h-3.5 w-3.5" /></button></form>
                  </div>
                  <div className="mt-2"><PrepButton interviewId={iv.id} has={!!iv.prepSheet} /></div>
                  {iv.prepSheet && <details className="mt-2" open><summary className="cursor-pointer text-xs text-accent-600">Prep Sheet</summary><Markdown text={iv.prepSheet} /></details>}
                </div>
              ))}
            </div>
            <form action={addInterviewAction.bind(null, app.id)} className="mt-3 flex flex-wrap items-end gap-2">
              <select name="kind" className="input w-auto py-1.5 text-sm">
                {Object.entries(INTERVIEW_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <input type="datetime-local" name="when" className="input w-auto py-1.5 text-sm" />
              <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="calendar" defaultChecked /> Add to Google Calendar</label>
              <button className="btn-secondary btn-sm">Add Interview</button>
            </form>
          </Section>

          {connections.length > 0 && (
            <Section title={`You know ${connections.length} ${connections.length === 1 ? "person" : "people"} at ${company.name}`}>
              <div className="space-y-2">
                {connections.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1">{c.linkedinUrl ? <a href={c.linkedinUrl} target="_blank" rel="noreferrer" className="hover:underline">{c.name}</a> : c.name}<span className="muted"> · {c.title ?? "connection"}</span></span>
                    <CopyButton text={referralDraft({ contactName: c.name, company: company.name, jobTitle: job.title, jobUrl: job.url, userName })} label="Copy Referral Request" />
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Contacts">
            <div className="space-y-2">
              {appContacts.map((c) => (
                <div key={c.id} className="flex items-start gap-2 text-sm">
                  <div className="flex-1">
                    <p className="font-medium">{c.name} <span className="muted font-normal">· {c.title ?? c.kind.replace("_", " ")}</span></p>
                    <p className="muted text-xs">{[c.email, c.phone].filter(Boolean).join(" · ")}</p>
                  </div>
                  <form action={deleteContactAction.bind(null, c.id)}><button className="btn-ghost btn-sm"><IconX className="h-3.5 w-3.5" /></button></form>
                </div>
              ))}
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-accent-600">Add contact</summary>
              <form action={addContactAction.bind(null, app.id)} className="mt-2 grid grid-cols-2 gap-2">
                <input name="name" placeholder="Name" className="input" required />
                <select name="kind" className="input"><option value="recruiter">Recruiter</option><option value="hiring_manager">Hiring manager</option><option value="other">Other</option></select>
                <input name="title" placeholder="Title" className="input" />
                <input name="email" placeholder="Email" className="input" />
                <input name="phone" placeholder="Phone" className="input" />
                <input name="linkedin" placeholder="LinkedIn URL" className="input" />
                <button className="btn-secondary btn-sm col-span-2">Save contact</button>
              </form>
            </details>
          </Section>

          <Section title="Details">
            <form action={updateApplicationAction.bind(null, app.id)} className="flex items-end gap-2">
              <label className="flex-1"><span className="label">Salary expectation you gave</span><input name="salary" defaultValue={app.salaryExpectation ?? ""} className="input" placeholder="e.g. 38k gross" /></label>
              <button className="btn-secondary btn-sm mb-0.5">Save</button>
            </form>
          </Section>

          <Section title="Notes">
            <form action={addNoteAction.bind(null, app.id)} className="flex gap-2">
              <textarea name="body" rows={2} className="input" placeholder="Anything worth remembering…" />
              <button className="btn-secondary btn-sm self-end">Add</button>
            </form>
            <div className="mt-3 space-y-2">
              {notes.map((n) => (
                <div key={n.id} className="group flex gap-2 rounded-lg bg-zinc-50 p-2.5 text-sm dark:bg-zinc-800/50">
                  <p className="flex-1 whitespace-pre-wrap">{n.body}</p>
                  <span className="text-xs text-zinc-400">{timeAgo(n.createdAt)}</span>
                  <form action={deleteNoteAction.bind(null, n.id)}><button className="text-zinc-400 hover:text-rose-600"><IconX className="h-3.5 w-3.5" /></button></form>
                </div>
              ))}
            </div>
          </Section>

          {job.description && (
            <Section title="Job description">
              <details><summary className="cursor-pointer text-sm text-accent-600">Show</summary><p className="mt-2 whitespace-pre-wrap text-sm">{job.description}</p></details>
            </Section>
          )}

          <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <ActionButton action={deleteApplicationAction.bind(null, app.id)} confirm="Click again to delete" success="Application deleted" className="btn-ghost btn-sm text-rose-600">
              Delete this Application
            </ActionButton>
          </div>
        </div>
      </aside>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="animate-in"><h3 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{title}</h3>{children}</section>;
}
