import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { getSession } from "@/server/auth";
import { connectGmail } from "@/server/gmail";

export async function GET(req: NextRequest) {
  const s = await getSession();
  if (!s || s.session.pending2fa) return NextResponse.redirect(new URL("/login", req.url));
  const jar = await cookies();
  const expected = jar.get("google_oauth_state")?.value;
  jar.delete("google_oauth_state");
  const code = req.nextUrl.searchParams.get("code");
  if (!code || !expected || req.nextUrl.searchParams.get("state") !== expected) {
    return NextResponse.redirect(new URL("/settings?gmail=error", req.url));
  }
  try {
    await connectGmail(await getDb(), s.user.id, code);
  } catch (e) {
    console.error("[google] connect failed", e);
    return NextResponse.redirect(new URL("/settings?gmail=error", req.url));
  }
  return NextResponse.redirect(new URL("/settings?gmail=connected", req.url));
}
