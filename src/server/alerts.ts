import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";
import type { AlertKind, AlertPrefs, Channel } from "@/db/schema";

/** Default channels per kind: Alerts reach the User everywhere; routine changes stay in-app. */
export const DEFAULT_CHANNELS: Record<AlertKind, Channel[]> = {
  interview: ["inapp", "push", "telegram"],
  offer: ["inapp", "push", "telegram"],
  recruiter_outreach: ["inapp", "push", "telegram"],
  hot_job: ["inapp", "push", "telegram"],
  digest: ["email", "telegram"],
  nudge: ["inapp"],
  stage_change: ["inapp"],
};

export const ALERT_KIND_LABEL: Record<AlertKind, string> = {
  interview: "Interview invites", offer: "Offers", recruiter_outreach: "Recruiter outreach", hot_job: "Hot matches (any source, at or above your threshold)",
  digest: "Morning Digest", nudge: "Follow-up Nudges", stage_change: "Other Stage changes",
};

export function channelsFor(prefs: AlertPrefs, kind: AlertKind): Channel[] {
  const p = prefs[kind] ?? {};
  const all: Channel[] = ["inapp", "push", "telegram", "email"];
  return all.filter((c) => (c in p ? !!p[c] : DEFAULT_CHANNELS[kind].includes(c)));
}

export function inQuietHours(now: Date, tz: string, start: number | null, end: number | null): boolean {
  if (start == null || end == null || start === end) return false;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(now));
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

/** `at` = when it actually happened (e.g. LinkedIn's own timestamp); defaults to now. */
export type NotifyInput = { kind: AlertKind; title: string; body?: string | null; url?: string | null; at?: Date | null };

/** News older than this (e.g. found on a first sync) is recorded with its real date but doesn't interrupt. */
const STALE_MS = 48 * 3600_000;

export async function notify(db: Db, userId: string, n: NotifyInput) {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!user) return;
  const now = new Date();
  const at = n.at && n.at < now ? n.at : now;
  const channels = channelsFor(user.alertPrefs, n.kind);
  if (channels.includes("inapp")) await db.insert(schema.notifications).values({ userId, kind: n.kind, title: n.title, body: n.body ?? null, url: n.url ?? null, createdAt: at });
  if (now.getTime() - at.getTime() > STALE_MS) return;
  // Quiet hours hold back interruptions; the in-app record is still there in the morning.
  if (inQuietHours(now, user.timezone, user.quietStartHour, user.quietEndHour)) return;
  const link = n.url ? `${process.env.APP_URL ?? ""}${n.url}` : process.env.APP_URL ?? "";
  if (channels.includes("telegram")) {
    const { sendTelegramToUser } = await import("./telegram");
    await sendTelegramToUser(db, userId, `*${escapeMd(n.title)}*${n.body ? `\n${escapeMd(n.body)}` : ""}${link ? `\n${link}` : ""}`).catch(logErr("telegram"));
  }
  if (channels.includes("push")) {
    const { sendPushToUser } = await import("./push");
    await sendPushToUser(db, userId, { title: n.title, body: n.body ?? "", url: n.url ?? "/" }).catch(logErr("push"));
  }
}

const logErr = (ch: string) => (e: unknown) => console.error(`[alerts] ${ch} delivery failed`, e);
export const escapeMd = (s: string) => s.replace(/([_*[\]()~`>#+\-=|{}.!\\])/g, "\\$1");

export async function unreadCount(db: Db, userId: string) {
  const rows = await db.select({ id: schema.notifications.id }).from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), isNull(schema.notifications.readAt)));
  return rows.length;
}
