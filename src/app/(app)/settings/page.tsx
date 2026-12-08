import { desc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AlertKind, Channel } from "@/db/schema";
import { ActionForm, Field, Submit } from "@/components/form";
import { PasswordFields, ExtensionPair, PushEnable, TelegramLink, TwoFactorSetup } from "@/components/settings-widgets";
import { timeAgo } from "@/components/stage";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { aiConfigured, aiQuotaToday } from "@/server/ai";
import { ALERT_KIND_LABEL, channelsFor } from "@/server/alerts";
import { getGmailConnection, googleConfigured } from "@/server/gmail";
import { pushConfigured } from "@/server/push";
import { getProfile } from "@/server/scoring";
import { telegramConfigured } from "@/server/telegram";
import { resendVerificationAction } from "../../(auth)/actions";
import {
  changePasswordAction, deleteAccountAction, disable2faAction, disconnectGmailAction, inviteAction, removeConnectionAction, removeUserAction,
  revokeInviteAction, saveAlertPrefsAction, saveProfileAction, setHuntPausedAction, syncMailNowAction,
} from "../actions";

export const metadata = { title: "Settings" };

const BANNERS: Record<string, [string, string]> = {
  connected: ["ok", "Gmail connected. The 90-day Backfill has started and continues automatically."],
  error: ["error", "Couldn't connect Gmail. Make sure your address is a test user on the Google OAuth app, then try again."],
  not_configured: ["error", "Google isn't configured yet — set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (see docs/SETUP.md)."],
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ gmail?: string; welcome?: string; verified?: string }> }) {
  const user = await requireUser();
  const db = await getDb();
  const sp = await searchParams;
  const [profile, gmail, quota, links, invites, users] = await Promise.all([
    getProfile(db, user.id), getGmailConnection(db, user.id), aiQuotaToday(),
    db.select().from(schema.connections).where(eq(schema.connections.userId, user.id)),
    user.isAdmin ? db.select().from(schema.invites).where(isNull(schema.invites.usedAt)).orderBy(desc(schema.invites.createdAt)) : [],
    user.isAdmin ? db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, isAdmin: schema.users.isAdmin, createdAt: schema.users.createdAt }).from(schema.users) : [],
  ]);
  const telegram = links.filter((l) => l.provider === "telegram");
  const pushes = links.filter((l) => l.provider === "webpush");
  const extensions = links.filter((l) => l.provider === "extension");
  const banner = sp.gmail ? BANNERS[sp.gmail] : null;
  const bf = gmail?.data.backfill;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="Settings" subtitle="Your profile, connections, alerts and data" />
      <nav className="sticky top-16 z-10 -mx-1 flex gap-1 overflow-x-auto rounded-2xl border border-zinc-200/70 bg-white/80 p-1 text-sm shadow-card backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/80">
        {[["profile", "Search Profile"], ["connections", "Connections"], ["alerts", "Alerts"], ["security", "Security"], ["data", "Your data"], ...(user.isAdmin ? [["admin", "Invites"]] : [])].map(([id, label]) => (
          <a key={id} href={`#${id}`} className="shrink-0 rounded-xl px-3 py-1.5 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white">{label}</a>
        ))}
      </nav>

      {sp.welcome && <Note tone="ok">Welcome! Start by connecting Gmail and filling in your Search Profile.</Note>}
      {sp.verified === "1" && <Note tone="ok">Email verified.</Note>}
      {banner && <Note tone={banner[0] as "ok" | "error"}>{banner[1]}</Note>}
      {!user.emailVerifiedAt && (
        <Note tone="warn">
          Please verify your email — check your inbox. <form action={resendVerificationAction} className="inline"><button className="underline">Resend</button></form>
        </Note>
      )}

      <Card id="profile" title="Search Profile" desc="What you're looking for. Powers every Match Score and your Daily Picks.">
        <ActionForm action={saveProfileAction}>
          <label className="block">
            <span className="label">CV (PDF or .txt)</span>
            <input type="file" name="cv" accept=".pdf,.txt,.md" className="block text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-sm dark:file:bg-zinc-800" />
            {profile?.cvFileName && <span className="muted mt-1 block text-xs">Current: {profile.cvFileName} ({profile.cvText?.length ?? 0} characters read)</span>}
          </label>
          <Field label="Target titles (comma-separated)" name="targetTitles" defaultValue={profile?.targetTitles.join(", ")} placeholder="Senior Full Stack Engineer, Backend Tech Lead" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Locations" name="locations" defaultValue={profile?.locations.join(", ")} placeholder="Tel Aviv, Herzliya" />
            <Field label="Seniority" name="seniority" defaultValue={profile?.seniority ?? ""} placeholder="Senior / Lead" />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="remoteOk" defaultChecked={profile?.remoteOk ?? true} /> Remote is OK</label>
          <Field label="Must-haves" name="mustHaves" defaultValue={profile?.mustHaves.join(", ")} placeholder="C#, Java, Node.js" />
          <Field label="Deal-breakers" name="dealBreakers" defaultValue={profile?.dealBreakers.join(", ")} placeholder="gambling, on-site 5 days" />
          <details className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800" open={!profile?.applicant?.phone}>
            <summary className="cursor-pointer text-sm font-medium">Application details <span className="muted font-normal">— what the extension's “Fill” types into application forms</span></summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="First name" name="applicant.firstName" defaultValue={profile?.applicant?.firstName ?? user.name.split(" ")[0]} />
              <Field label="Last name" name="applicant.lastName" defaultValue={profile?.applicant?.lastName ?? user.name.split(" ").slice(1).join(" ")} />
              <Field label="Email for applications" name="applicant.email" type="email" defaultValue={profile?.applicant?.email ?? user.email} />
              <Field label="Phone" name="applicant.phone" type="tel" defaultValue={profile?.applicant?.phone ?? ""} placeholder="+972 50 000 0000" />
              <Field label="City" name="applicant.city" defaultValue={profile?.applicant?.city ?? ""} placeholder="Tel Aviv" />
              <Field label="LinkedIn URL" name="applicant.linkedin" defaultValue={profile?.applicant?.linkedin ?? ""} placeholder="https://www.linkedin.com/in/you" />
              <Field label="GitHub URL" name="applicant.github" defaultValue={profile?.applicant?.github ?? ""} />
              <Field label="Website / portfolio" name="applicant.website" defaultValue={profile?.applicant?.website ?? ""} />
            </div>
          </details>
          <label className="block">
            <span className="label">Job searches the extension reads every 3 hours (one URL per line)</span>
            <textarea name="searchUrls" rows={3} className="input font-mono text-xs" defaultValue={profile?.searchUrls?.join("\n") ?? ""}
              placeholder={"https://www.linkedin.com/jobs/search/?keywords=backend%20engineer&location=Israel&f_TPR=r86400\nhttps://my.greenhouse.io/jobs/search?query=full%20stack&location=Israel"} />
            <span className="muted mt-1 block text-xs">LinkedIn or MyGreenhouse search pages. Leave empty to search LinkedIn for your target titles, posted in the last 24h.</span>
          </label>
          <Submit className="btn-primary">Save profile</Submit>
        </ActionForm>
      </Card>

      <Card id="connections" title="Connections">
        <Row title="Gmail" desc={gmail ? `${gmail.label} · ${gmail.data.lastSyncAt ? `synced ${timeAgo(new Date(gmail.data.lastSyncAt))}` : "waiting for first sync"}` : "Reads job-related emails only. Non-job mail is never stored or sent to AI."}>
          {gmail ? (
            <div className="flex flex-wrap gap-2">
              {gmail.data.lastError?.startsWith("Google access expired") && <a href="/api/google/connect" className="btn-primary btn-sm">Reconnect</a>}
              <ActionForm action={syncMailNowAction} className="flex flex-wrap items-center gap-2"><Submit className="btn-secondary btn-sm">Sync now</Submit></ActionForm>
              <form action={disconnectGmailAction}><button className="btn-ghost btn-sm text-rose-600">Disconnect</button></form>
            </div>
          ) : (
            <a href="/api/google/connect" className={`btn-primary btn-sm ${googleConfigured() ? "" : "pointer-events-none opacity-50"}`}>Connect Gmail</a>
          )}
        </Row>
        {gmail && (
          <p className="muted -mt-2 mb-3 text-xs">
            Backfill (last 90 days): {bf?.done ? `done — ${bf.stored} job emails found` : `in progress — ${bf?.processed ?? 0} checked, ${bf?.stored ?? 0} job emails`}
            {gmail.data.lastError && <span className="text-rose-600"> · Last error: {gmail.data.lastError}</span>}
          </p>
        )}
        <p className="muted mb-4 text-xs">AI today: {quota.used}/{quota.limit} requests (Gemini free tier){aiConfigured() ? "" : " · GEMINI_API_KEY not set"}</p>

        <Row title="Telegram" desc={telegram.length ? `Linked (${telegram.map((t) => t.label).join(", ")})` : telegramConfigured() ? "Alerts and the Morning Digest in Telegram" : "Not configured (TELEGRAM_BOT_TOKEN)"}>
          {telegram.length ? telegram.map((t) => <form key={t.id} action={removeConnectionAction.bind(null, t.id)}><button className="btn-ghost btn-sm text-rose-600">Unlink</button></form>)
            : telegramConfigured() && <TelegramLink />}
        </Row>
        <Row title="Push notifications" desc={pushConfigured() ? `${pushes.length} device(s)` : "Not configured (VAPID keys)"}>
          {pushConfigured() && <PushEnable publicKey={process.env.VAPID_PUBLIC_KEY!} />}
        </Row>
        <Row title="Chrome extension" desc={extensions.length ? `Paired: ${extensions.map((e) => `${e.label ?? "browser"} (${e.data.lastSyncAt ? `synced ${timeAgo(new Date(e.data.lastSyncAt as number))}` : "not synced yet"})`).join(", ")}` : "Syncs LinkedIn, MyGreenhouse and adds “Track this job”"}>
          <div className="flex flex-wrap items-center gap-2">
            <ExtensionPair />
            {extensions.map((e) => <form key={e.id} action={removeConnectionAction.bind(null, e.id)}><button className="btn-ghost btn-sm text-rose-600">Unpair</button></form>)}
          </div>
        </Row>
      </Card>

      <Card id="alerts" title="Alerts" desc="Choose where each kind of update reaches you. Quiet hours hold back push and Telegram.">
        <ActionForm action={saveAlertPrefsAction}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-xs text-zinc-500"><tr><th className="pb-2 text-left font-medium" />{(["In-app", "Push", "Telegram", "Email"]).map((c) => <th key={c} className="pb-2 font-medium">{c}</th>)}</tr></thead>
              <tbody>
                {(Object.keys(ALERT_KIND_LABEL) as AlertKind[]).map((k) => {
                  const on = channelsFor(user.alertPrefs, k);
                  return (
                    <tr key={k} className="border-t border-zinc-100 dark:border-zinc-800">
                      <td className="py-2">{ALERT_KIND_LABEL[k]}</td>
                      {(["inapp", "push", "telegram", "email"] as Channel[]).map((c) => (
                        <td key={c} className="py-2 text-center"><input type="checkbox" name={`${k}.${c}`} defaultChecked={on.includes(c)} /></td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Quiet from (hour)" name="quietStart" type="number" min={0} max={23} defaultValue={user.quietStartHour ?? ""} placeholder="22" />
            <Field label="Quiet until (hour)" name="quietEnd" type="number" min={0} max={23} defaultValue={user.quietEndHour ?? ""} placeholder="7" />
            <Field label="Ghosted after (days)" name="ghostedDays" type="number" min={3} defaultValue={user.ghostedDays} />
            <Field label="Nudge after (days)" name="nudgeDays" type="number" min={2} defaultValue={user.nudgeDays} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Hot match from score" name="hotScore" type="number" min={50} max={100} defaultValue={user.hotScore} hint="Any Source; each job alerts once" />
            <Field label="Weekly application goal" name="weeklyGoal" type="number" min={1} max={100} defaultValue={user.weeklyGoal} />
            <Field label="Time zone" name="timezone" defaultValue={user.timezone} />
          </div>
          <Submit className="btn-primary">Save alerts</Submit>
        </ActionForm>
      </Card>

      <Card id="security" title="Security">
        <div className="space-y-6">
          <div>
            <h3 className="mb-2 text-sm font-medium">Two-factor authentication</h3>
            {user.totpEnabled ? (
              <ActionForm action={disable2faAction} className="flex flex-wrap items-start gap-2">
                <span className="w-full text-sm text-emerald-600">On ✓</span>
                <input name="password" type="password" placeholder="Password to turn off" className="input w-56" required />
                <Submit className="btn-secondary">Turn off</Submit>
              </ActionForm>
            ) : <TwoFactorSetup />}
          </div>
          <div>
            <h3 className="mb-2 text-sm font-medium">Change password</h3>
            <ActionForm action={changePasswordAction} className="grid max-w-sm gap-3"><PasswordFields /><Submit className="btn-secondary">Change password</Submit></ActionForm>
          </div>
        </div>
      </Card>

      <Card id="data" title="Your data">
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1">Download everything you have here.</span>
            <a href="/api/export?format=json" className="btn-secondary btn-sm">Export JSON</a>
            <a href="/api/export?format=csv" className="btn-secondary btn-sm">Export Applications CSV</a>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex-1">{user.huntPaused ? "Your hunt is paused (no picks, nudges or digests; Ghosted timers frozen)." : "Pause the hunt — happens automatically when you mark an Application Hired."}</span>
            <form action={setHuntPausedAction.bind(null, !user.huntPaused)}><button className="btn-secondary btn-sm">{user.huntPaused ? "Resume hunt" : "Pause hunt"}</button></form>
          </div>
          <details className="rounded-lg border border-rose-200 p-3 dark:border-rose-900">
            <summary className="cursor-pointer font-medium text-rose-600">Delete my account</summary>
            <p className="muted my-2 text-xs">Permanently erases all your Applications, Job Emails, CV and Contacts, and revokes Gmail access. This can't be undone.</p>
            <ActionForm action={deleteAccountAction} className="grid max-w-sm gap-2">
              <input name="password" type="password" placeholder="Password" className="input" required />
              <input name="confirm" placeholder='Type "DELETE"' className="input" required />
              <Submit className="btn bg-rose-600 text-white hover:bg-rose-700">Delete everything</Submit>
            </ActionForm>
          </details>
        </div>
      </Card>

      {user.isAdmin && (
        <Card id="admin" title="Invites (Admin)" desc="Invite friends. You can remove Users, but you can't see their data.">
          <ActionForm action={inviteAction} className="flex flex-wrap items-start gap-2">
            <input name="email" type="email" placeholder="friend@gmail.com" className="input max-w-xs" required />
            <Submit className="btn-primary">Send invite</Submit>
          </ActionForm>
          <p className="muted mt-2 text-xs">Also add each friend as a <b>test user</b> on your Google OAuth consent screen, or their Gmail won't connect.</p>
          <div className="mt-4 divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {users.map((u) => (
              <div key={u.id} className="flex items-center gap-2 py-2">
                <span className="flex-1">{u.name} <span className="muted">· {u.email}{u.isAdmin ? " · Admin" : ""}</span></span>
                {!u.isAdmin && <form action={removeUserAction.bind(null, u.id)}><button className="btn-ghost btn-sm text-rose-600">Remove</button></form>}
              </div>
            ))}
            {invites.map((i) => (
              <div key={i.id} className="flex items-center gap-2 py-2">
                <span className="muted flex-1">{i.email} · invited {timeAgo(i.createdAt)}{i.expiresAt < new Date() ? " · expired" : ""}</span>
                <form action={revokeInviteAction.bind(null, i.id)}><button className="btn-ghost btn-sm">Revoke</button></form>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function Card({ id, title, desc, children }: { id: string; title: string; desc?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="card animate-in scroll-mt-32 p-6">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      {desc && <p className="muted mt-0.5 text-sm">{desc}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

function Row({ title, desc, children }: { title: string; desc: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 pb-3 last:border-0 dark:border-zinc-800">
      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{title}</p><p className="muted text-xs">{desc}</p></div>
      {children}
    </div>
  );
}

function Note({ tone, children }: { tone: "ok" | "error" | "warn"; children: React.ReactNode }) {
  const c = { ok: "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300", error: "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300", warn: "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" }[tone];
  return <div className={`animate-in rounded-2xl px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export const dynamic = "force-dynamic";
