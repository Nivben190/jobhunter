import { NextResponse, type NextRequest } from "next/server";
import { after } from "next/server";
import { getDb } from "@/db";
import { syncNewMail, userIdForGmailAddress } from "@/server/gmail";

/** Pub/Sub push endpoint: Google tells us "mailbox X has new history"; we fetch the details ourselves. */
export async function POST(req: NextRequest) {
  if (!process.env.GMAIL_PUSH_TOKEN || req.nextUrl.searchParams.get("token") !== process.env.GMAIL_PUSH_TOKEN) {
    return new NextResponse("forbidden", { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { message?: { data?: string } } | null;
  const data = body?.message?.data ? JSON.parse(Buffer.from(body.message.data, "base64").toString("utf8")) as { emailAddress?: string } : null;
  if (data?.emailAddress) {
    const db = await getDb();
    const userId = await userIdForGmailAddress(db, data.emailAddress);
    // Acknowledge immediately; process after the response so Pub/Sub doesn't retry.
    if (userId) after(() => syncNewMail(db, userId).then(() => undefined).catch((e) => console.error("[gmail push]", e)));
  }
  return new NextResponse(null, { status: 204 });
}
