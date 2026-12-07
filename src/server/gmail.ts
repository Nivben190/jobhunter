import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import { decrypt, encrypt } from "@/lib/crypto";
import { GMAIL_BACKFILL_QUERY } from "@/domain/prefilter";
import { AiUnavailable } from "./ai";
import { appUrl } from "./email";
import { ingestEmail, type RawEmail } from "./intake";

/** Gmail (read-only) + Calendar events, via Google OAuth in "Testing" mode (ADR 0001/0002). */

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/calendar.events",
  "openid", "email",
];
export const RECONNECT = "Google access expired — click Connect Gmail again";
export const googleConfigured =() => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const redirectUri = () => appUrl("/api/google/callback");

export type GmailData = {
  refreshToken: string; // encrypted
  accessToken?: string; // encrypted
  accessExpiresAt?: number;
  historyId?: string;
  backfill?: { pageToken?: string | null; index: number; done: boolean; processed: number; stored: number };
  watchExpiresAt?: number;
  lastSyncAt?: number;
  lastError?: string | null;
};

export function googleAuthUrl(state: string) {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirectUri(), response_type: "code", scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  if (!res.ok) throw new Error(`Google token ${res.status}: ${await res.text()}`);
  return res.json() as Promise<{ access_token: string; expires_in: number; refresh_token?: string }>;
}

export async function connectGmail(db: Db, userId: string, code: string) {
  const t = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri() });
  if (!t.refresh_token) throw new Error("Google didn't return a refresh token. Remove the app's access in your Google account and try again.");
  const profile = await gmailFetch<{ emailAddress: string; historyId: string }>(t.access_token, "/profile");
  const data: GmailData = {
    refreshToken: encrypt(t.refresh_token), accessToken: encrypt(t.access_token), accessExpiresAt: Date.now() + (t.expires_in - 60) * 1000,
    historyId: profile.historyId, backfill: { pageToken: null, index: 0, done: false, processed: 0, stored: 0 },
  };
  await db.delete(schema.connections).where(and(eq(schema.connections.userId, userId), eq(schema.connections.provider, "gmail")));
  await db.insert(schema.connections).values({ userId, provider: "gmail", label: profile.emailAddress, lookupKey: profile.emailAddress.toLowerCase(), data });
  await startWatch(db, userId).catch((e) => console.warn("[gmail] watch not started:", e instanceof Error ? e.message : e));
}

export async function getGmailConnection(db: Db, userId: string) {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.userId, userId), eq(schema.connections.provider, "gmail")));
  return c ? { ...c, data: c.data as unknown as GmailData } : null;
}

async function saveData(db: Db, id: string, data: GmailData) {
  await db.update(schema.connections).set({ data: data as unknown as Record<string, unknown> }).where(eq(schema.connections.id, id));
}

/** A valid access token for the User's Google account, refreshing when needed. */
export async function googleAccessToken(db: Db, userId: string): Promise<string | null> {
  const c = await getGmailConnection(db, userId);
  if (!c) return null;
  if (c.data.accessToken && (c.data.accessExpiresAt ?? 0) > Date.now()) return decrypt(c.data.accessToken);
  let t: Awaited<ReturnType<typeof tokenRequest>>;
  try {
    t = await tokenRequest({ refresh_token: decrypt(c.data.refreshToken), grant_type: "refresh_token" });
  } catch (e) {
    // Testing-mode OAuth apps get refresh tokens that expire after 7 days (docs/SETUP.md §3).
    if (String(e).includes("invalid_grant")) {
      if (c.data.lastError !== RECONNECT) {
        await saveData(db, c.id, { ...c.data, lastError: RECONNECT });
        const { notify } = await import("./alerts");
        await notify(db, userId, { kind: "stage_change", title: "Reconnect Gmail", body: "Google access expired (happens weekly in testing mode).", url: "/settings#connections" });
      }
      return null;
    }
    throw e;
  }
  await saveData(db, c.id, { ...c.data, accessToken: encrypt(t.access_token), accessExpiresAt: Date.now() + (t.expires_in - 60) * 1000 });
  return t.access_token;
}

async function gmailFetch<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me${path}`, { ...init, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init?.headers } });
  if (!res.ok) throw Object.assign(new Error(`Gmail ${res.status}: ${(await res.text()).slice(0, 200)}`), { status: res.status });
  return res.json() as Promise<T>;
}

export async function disconnectGmail(db: Db, userId: string) {
  const c = await getGmailConnection(db, userId);
  if (!c) return;
  try {
    const token = await googleAccessToken(db, userId);
    if (token) await gmailFetch(token, "/stop", { method: "POST" }).catch(() => {});
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(decrypt(c.data.refreshToken))}`, { method: "POST" });
  } catch { /* revoke best-effort; we delete our copy regardless */ }
  await db.delete(schema.connections).where(eq(schema.connections.id, c.id));
}

// ---------- message parsing ----------

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] };
type Message = { id: string; threadId: string; internalDate: string; snippet: string; payload: Part };

const b64 = (s: string) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");

function findPart(p: Part, mime: string): string | null {
  if (p.mimeType === mime && p.body?.data) return b64(p.body.data);
  for (const c of p.parts ?? []) { const r = findPart(c, mime); if (r) return r; }
  return null;
}

export function htmlToText(html: string) {
  return html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, "$2 ($1)").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

export function toRawEmail(m: Message): RawEmail {
  const h = (n: string) => m.payload.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? "";
  const body = findPart(m.payload, "text/plain") ?? htmlToText(findPart(m.payload, "text/html") ?? m.snippet ?? "");
  return { gmailMessageId: m.id, threadId: m.threadId, from: h("from"), subject: h("subject"), snippet: m.snippet, body, receivedAt: new Date(Number(m.internalDate)) };
}

async function ingestById(db: Db, userId: string, token: string, id: string) {
  const m = await gmailFetch<Message>(token, `/messages/${id}?format=full`);
  return ingestEmail(db, userId, toRawEmail(m));
}

// ---------- Backfill (90 days, resumable within the AI quota) ----------

export async function runBackfill(db: Db, userId: string, maxMessages = 200, timeBudgetMs = 150_000): Promise<{ done: boolean; processed: number }> {
  const c = await getGmailConnection(db, userId);
  if (!c || c.data.backfill?.done) return { done: true, processed: 0 };
  const token = await googleAccessToken(db, userId);
  if (!token) return { done: true, processed: 0 };
  const bf = c.data.backfill ?? { pageToken: null, index: 0, done: false, processed: 0, stored: 0 };
  let handled = 0;
  const deadline = Date.now() + timeBudgetMs;
  try {
    outer: while (handled < maxMessages) {
      const q = encodeURIComponent(`${GMAIL_BACKFILL_QUERY} newer_than:90d`);
      const page = await gmailFetch<{ messages?: { id: string }[]; nextPageToken?: string }>(token, `/messages?q=${q}&maxResults=50${bf.pageToken ? `&pageToken=${bf.pageToken}` : ""}`);
      const ids = page.messages ?? [];
      while (bf.index < ids.length && handled < maxMessages) {
        if (Date.now() > deadline) break outer;
        let r;
        try {
          r = await ingestById(db, userId, token, ids[bf.index].id);
        } catch (e) {
          // Free-tier per-minute limit: wait for the window to reset and retry the same message (time permitting).
          const perMinute = e instanceof AiUnavailable && e.retryable && !e.message.includes("quota reached");
          if (perMinute && deadline - Date.now() > 40_000) { await new Promise((res) => setTimeout(res, 20_000)); continue; }
          throw e;
        }
        bf.index++; bf.processed++; handled++;
        if (r === "stored") bf.stored++;
        if (handled % 10 === 0) await saveData(db, c.id, { ...c.data, backfill: bf }); // keep progress if the function is cut off
      }
      if (bf.index < ids.length) break; // budget used up mid-page
      if (!page.nextPageToken) { bf.done = true; break; }
      bf.pageToken = page.nextPageToken; bf.index = 0;
    }
    await saveData(db, c.id, { ...c.data, backfill: bf, lastError: null, lastSyncAt: Date.now() });
  } catch (e) {
    // Quota/temporary AI limits are expected (resume later); anything else must be visible in Settings.
    const quiet = e instanceof AiUnavailable && e.retryable;
    await saveData(db, c.id, { ...c.data, backfill: bf, lastError: quiet ? null : String(e instanceof Error ? e.message : e).slice(0, 300) });
    if (!(e instanceof AiUnavailable)) throw e;
  }
  return { done: bf.done, processed: handled };
}

// ---------- Incremental sync (push or scheduled) ----------

export async function syncNewMail(db: Db, userId: string): Promise<number> {
  const c = await getGmailConnection(db, userId);
  if (!c) return 0;
  const token = await googleAccessToken(db, userId);
  if (!token) return 0;
  let historyId = c.data.historyId;
  let n = 0;
  try {
    if (!historyId) {
      historyId = (await gmailFetch<{ historyId: string }>(token, "/profile")).historyId;
    } else {
      let pageToken: string | undefined;
      const ids = new Set<string>();
      let latest = historyId;
      do {
        const h = await gmailFetch<{ history?: { messagesAdded?: { message: { id: string; labelIds?: string[] } }[] }[]; historyId: string; nextPageToken?: string }>(
          token, `/history?startHistoryId=${historyId}&historyTypes=messageAdded${pageToken ? `&pageToken=${pageToken}` : ""}`);
        for (const rec of h.history ?? []) for (const a of rec.messagesAdded ?? []) {
          if (!a.message.labelIds?.some((l) => l === "SENT" || l === "DRAFT" || l === "CHAT")) ids.add(a.message.id);
        }
        latest = h.historyId; pageToken = h.nextPageToken;
      } while (pageToken);
      for (const id of ids) { await ingestById(db, userId, token, id); n++; }
      historyId = latest;
    }
    await saveData(db, c.id, { ...c.data, historyId, lastSyncAt: Date.now(), lastError: null });
  } catch (e) {
    const status = (e as { status?: number }).status;
    // 404 = history too old; restart from now (the Backfill covers older mail).
    if (status === 404) await saveData(db, c.id, { ...c.data, historyId: undefined });
    else if (!(e instanceof AiUnavailable)) { await saveData(db, c.id, { ...c.data, lastError: String(e) }); throw e; }
  }
  return n;
}

/** Gmail push via Pub/Sub; must be renewed at least every 7 days (the scheduler does it daily). */
export async function startWatch(db: Db, userId: string) {
  const topic = process.env.GMAIL_PUBSUB_TOPIC;
  if (!topic) return;
  const token = await googleAccessToken(db, userId);
  const c = await getGmailConnection(db, userId);
  if (!token || !c) return;
  const r = await gmailFetch<{ historyId: string; expiration: string }>(token, "/watch", { method: "POST", body: JSON.stringify({ topicName: topic, labelIds: ["INBOX"] }) });
  await saveData(db, c.id, { ...c.data, watchExpiresAt: Number(r.expiration), historyId: c.data.historyId ?? r.historyId });
}

export async function userIdForGmailAddress(db: Db, address: string) {
  const [c] = await db.select().from(schema.connections).where(and(eq(schema.connections.provider, "gmail"), eq(schema.connections.lookupKey, address.toLowerCase())));
  return c?.userId ?? null;
}

// ---------- Calendar (Interviews) ----------

export async function createCalendarEvent(db: Db, userId: string, ev: { summary: string; description: string; start: Date; minutes: number }) {
  const token = await googleAccessToken(db, userId);
  if (!token) return null;
  const res = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({
      summary: ev.summary, description: ev.description,
      start: { dateTime: ev.start.toISOString() }, end: { dateTime: new Date(ev.start.getTime() + ev.minutes * 60_000).toISOString() },
      reminders: { useDefault: true },
    }),
  });
  if (!res.ok) throw new Error(`Calendar ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return ((await res.json()) as { id: string }).id;
}
