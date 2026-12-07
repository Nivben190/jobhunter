import { and, eq } from "drizzle-orm";
import * as webpush from "web-push";
import type { Db } from "@/db";
import { schema } from "@/db";

export const pushConfigured = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

export async function sendPushToUser(db: Db, userId: string, payload: { title: string; body: string; url: string }) {
  if (!pushConfigured()) return;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  const subs = await db.select().from(schema.connections).where(and(eq(schema.connections.userId, userId), eq(schema.connections.provider, "webpush")));
  for (const s of subs) {
    try {
      await webpush.sendNotification(s.data as unknown as webpush.PushSubscription, JSON.stringify(payload));
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.delete(schema.connections).where(eq(schema.connections.id, s.id)); // expired subscription
      else throw e;
    }
  }
}
