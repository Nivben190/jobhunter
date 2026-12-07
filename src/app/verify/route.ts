import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb, schema } from "@/db";
import { consumeToken } from "@/server/auth";

export async function GET(req: NextRequest) {
  const userId = await consumeToken(req.nextUrl.searchParams.get("token") ?? "", "verify_email");
  if (userId) {
    const db = await getDb();
    await db.update(schema.users).set({ emailVerifiedAt: new Date() }).where(eq(schema.users.id, userId));
  }
  return NextResponse.redirect(new URL(userId ? "/settings?verified=1" : "/settings?verified=0", req.url));
}
