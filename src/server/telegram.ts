import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { schema } from "@/db";

/** Telegram bot (free). Users link by opening t.me/<bot>?start=<code>; the webhook stores their chat id. */

export const telegramConfigured = () => !!process.env.TELEGRAM_BOT_TOKEN;

export async function telegramApi(method: string, body: Record<string, unknown>) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN not set");
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Telegram ${method} ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function sendTelegramToUser(db: Db, userId: string, markdownV2: string) {
  if (!telegramConfigured()) return;
  const links = await db.select().from(schema.connections).where(and(eq(schema.connections.userId, userId), eq(schema.connections.provider, "telegram")));
  for (const l of links) {
    await telegramApi("sendMessage", { chat_id: l.lookupKey, text: markdownV2, parse_mode: "MarkdownV2", disable_web_page_preview: true });
  }
}
