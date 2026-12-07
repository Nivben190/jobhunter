import { NextResponse, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { consumeToken } from "@/server/auth";
import { telegramApi } from "@/server/telegram";

/** Telegram bot webhook: "/start <code>" links the chat to the User who generated the code. */
export async function POST(req: NextRequest) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) return new NextResponse("forbidden", { status: 403 });
  const update = (await req.json()) as { message?: { chat: { id: number; username?: string; first_name?: string }; text?: string } };
  const msg = update.message;
  if (!msg?.text) return NextResponse.json({ ok: true });
  const m = msg.text.match(/^\/start\s+(\S+)/);
  if (m) {
    const userId = await consumeToken(m[1], "telegram_link");
    if (userId) {
      const db = await getDb();
      await db.insert(schema.connections).values({ userId, provider: "telegram", lookupKey: String(msg.chat.id), label: msg.chat.username ? `@${msg.chat.username}` : msg.chat.first_name ?? "Telegram" });
      await telegramApi("sendMessage", { chat_id: msg.chat.id, text: "✅ Linked! You'll get job-hunt Alerts and your Morning Digest here." });
    } else {
      await telegramApi("sendMessage", { chat_id: msg.chat.id, text: "That link expired. Open Settings → Connections → Link Telegram again." });
    }
  } else {
    await telegramApi("sendMessage", { chat_id: msg.chat.id, text: "I send your job-hunt Alerts. Link me from Settings → Connections in the app." });
  }
  return NextResponse.json({ ok: true });
}
