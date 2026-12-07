import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomToken } from "@/lib/crypto";
import { getSession } from "@/server/auth";
import { googleAuthUrl, googleConfigured } from "@/server/gmail";

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.session.pending2fa) return NextResponse.redirect(new URL("/login", req.url));
  if (!googleConfigured()) return NextResponse.redirect(new URL("/settings?gmail=not_configured", req.url));
  const state = randomToken(16);
  (await cookies()).set("google_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  return NextResponse.redirect(googleAuthUrl(state));
}
