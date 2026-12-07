import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { runDaily, runFrequent } from "@/server/scheduler";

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
  if (task === "frequent") log = await runFrequent(db);
  else if (task === "daily") log = await runDaily(db);
  else return new NextResponse("unknown task", { status: 404 });
  return NextResponse.json({ task, ms: Date.now() - started, log });
}
