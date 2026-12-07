import { and, eq, gt, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb, schema } from "@/db";
import { randomToken, sha256 } from "@/lib/crypto";
import { appUrl, button, emailLayout, sendEmail } from "./email";

export const SESSION_COOKIE = "jh_session";
const SESSION_DAYS = 30;

export type User = typeof schema.users.$inferSelect;

export async function createSession(userId: string, pending2fa: boolean) {
  const db = await getDb();
  const token = randomToken();
  const expiresAt = new Date(Date.now() + (pending2fa ? 10 * 60_000 : SESSION_DAYS * 86400_000));
  await db.insert(schema.sessions).values({ id: sha256(token), userId, expiresAt, pending2fa });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(schema.sessions).where(eq(schema.sessions.id, sha256(token)));
  }
  jar.delete(SESSION_COOKIE);
}

/** Current session + user (cached per request). */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({ session: schema.sessions, user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, sha256(token)), gt(schema.sessions.expiresAt, new Date())));
  return row ?? null;
});

/** Every page and action that touches data calls this; all queries are then scoped by user.id. */
export async function requireUser(): Promise<User> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.session.pending2fa) redirect("/login/2fa");
  return s.user;
}

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (!u.isAdmin) redirect("/");
  return u;
}

// ---------- one-time tokens (verify email, reset password, pairing, telegram) ----------

type TokenKind = typeof schema.authTokens.$inferInsert.kind;

export async function issueToken(userId: string, kind: TokenKind, ttlMinutes: number, token = randomToken()) {
  const db = await getDb();
  await db.insert(schema.authTokens).values({ userId, kind, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMinutes * 60_000) });
  return token;
}

export async function consumeToken(token: string, kind: TokenKind) {
  const db = await getDb();
  const [row] = await db.select().from(schema.authTokens).where(and(
    eq(schema.authTokens.tokenHash, sha256(token)), eq(schema.authTokens.kind, kind),
    isNull(schema.authTokens.usedAt), gt(schema.authTokens.expiresAt, new Date()),
  ));
  if (!row) return null;
  await db.update(schema.authTokens).set({ usedAt: new Date() }).where(eq(schema.authTokens.id, row.id));
  return row.userId;
}

export async function sendVerificationEmail(user: { id: string; email: string; name: string }) {
  const token = await issueToken(user.id, "verify_email", 60 * 24);
  await sendEmail(user.email, "Verify your email", emailLayout(`Hi ${user.name}`,
    `<p>Confirm your email address to finish setting up Job Hunt.</p>${button(appUrl(`/verify?token=${token}`), "Verify email")}`));
}

export async function sendResetEmail(user: { id: string; email: string }) {
  const token = await issueToken(user.id, "reset_password", 60);
  await sendEmail(user.email, "Reset your password", emailLayout("Reset your password",
    `<p>This link works for one hour.</p>${button(appUrl(`/reset?token=${token}`), "Choose a new password")}<p>If you didn't ask for this, ignore this email.</p>`));
}

// ---------- invites ----------

export async function createInvite(invitedBy: string, email: string) {
  const db = await getDb();
  const token = randomToken();
  await db.insert(schema.invites).values({ email: email.toLowerCase().trim(), tokenHash: sha256(token), invitedBy, expiresAt: new Date(Date.now() + 7 * 86400_000) });
  await sendEmail(email, "You're invited to Job Hunt", emailLayout("You're invited",
    `<p>You've been invited to a private job-search tracker. It reads job-related emails you choose to connect and tracks your applications in one place.</p>
     <p><b>Privacy:</b> your data is visible only to you — not even the person who invited you can see it. Job-related emails are read by Google's free Gemini AI tier, which Google may use to improve its products.</p>
     ${button(appUrl(`/register?invite=${token}`), "Create your account")}<p>This invite expires in 7 days.</p>`));
  return token;
}

export async function findInvite(token: string) {
  const db = await getDb();
  const [inv] = await db.select().from(schema.invites).where(and(
    eq(schema.invites.tokenHash, sha256(token)), isNull(schema.invites.usedAt), gt(schema.invites.expiresAt, new Date()),
  ));
  return inv ?? null;
}

export async function hasAnyUser() {
  const db = await getDb();
  return (await db.select({ id: schema.users.id }).from(schema.users).limit(1)).length > 0;
}
