import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import { getSession } from "@/server/auth";

/** Bell dropdown: latest notifications (GET) and mark-all-read (POST). */
export async function GET() {
  const s = await getSession();
  if (!s || s.session.pending2fa) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  const rows = await db.select().from(schema.notifications).where(eq(schema.notifications.userId, s.user.id)).orderBy(desc(schema.notifications.createdAt)).limit(25);
  return NextResponse.json({ items: rows.map((n) => ({ id: n.id, title: n.title, body: n.body, url: n.url, createdAt: n.createdAt.getTime(), read: !!n.readAt })) });
}

export async function POST() {
  const s = await getSession();
  if (!s || s.session.pending2fa) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = await getDb();
  await db.update(schema.notifications).set({ readAt: new Date() }).where(and(eq(schema.notifications.userId, s.user.id), isNull(schema.notifications.readAt)));
  return NextResponse.json({ ok: true });
}
