import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { runDaily, runFrequent } from "@/server/scheduler";
import { ai, availableModels } from "@/server/ai";
import { schema, type Db } from "@/db";

/** Which integrations are configured, plus a live DB query and one tiny AI call. Never returns secret values. */
async function health(db: Db) {
  const set = (k: string) => !!process.env[k];
  const out: Record<string, unknown> = {
    database: process.env.DATABASE_URL ? "neon" : "pglite",
    users: (await db.select({ id: schema.users.id }).from(schema.users)).length,
    configured: {
      gemini: set("GEMINI_API_KEY"), google: set("GOOGLE_CLIENT_ID") && set("GOOGLE_CLIENT_SECRET"), gmailPush: set("GMAIL_PUBSUB_TOPIC"),
      resend: set("RESEND_API_KEY"), telegram: set("TELEGRAM_BOT_TOKEN"), push: set("VAPID_PUBLIC_KEY"), appUrl: process.env.APP_URL ?? null,
    },
  };
  try {
    if (process.env.GEMINI_API_KEY) out.models = await availableModels(process.env.GEMINI_API_KEY);
    out.ai = (await ai({ system: "Reply with exactly: OK", prompt: "ping", fast: true })).trim().slice(0, 20);
    // Same shape of call the email reader makes (structured JSON output).
    const { extractFromEmail } = await import("@/server/extract");
    const x = await extractFromEmail({ from: "no-reply@aidoc.com", subject: "Aidoc | Thank you for your interest in the Backend Tech Lead role", receivedAt: new Date(),
      body: "Thank you for applying to the Backend Tech Lead role at Aidoc. After reviewing your application, we've decided not to continue with the process at this stage." });
    out.aiStructured = x.signals.map((s) => `${s.kind}:${s.companyName}:${s.roleTitle}`).join(", ") || `isJobRelated=${x.isJobRelated}`;
  } catch (e) {
    out.ai = `error: ${e instanceof Error ? e.message.slice(0, 200) : e}`;
  }
  return out;
}

export const maxDuration = 300;

/**
 * Scheduled work. Called by GitHub Actions (every 2h: "frequent") and Vercel cron (daily: "daily").
 * Vercel cron sends "Authorization: Bearer $CRON_SECRET" automatically when CRON_SECRET is set.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ task: string }> }) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("forbidden", { status: 403 });
  const { task } = await params;
  const db = await getDb();
  const started = Date.now();
  let log: string[];
  if (task === "health") return NextResponse.json(await health(db));
  if (task === "frequent") log = await runFrequent(db);
  else if (task === "daily") log = await runDaily(db);
  else return new NextResponse("unknown task", { status: 404 });
  return NextResponse.json({ task, ms: Date.now() - started, log });
}
