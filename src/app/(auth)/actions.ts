"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { hashPassword, verifyPassword, verifyTotp, decrypt } from "@/lib/crypto";
import {
  consumeToken, createSession, destroySession, findInvite, getSession, hasAnyUser, sendResetEmail, sendVerificationEmail,
} from "@/server/auth";

export type FormState = { error?: string; ok?: string } | undefined;

const password = z.string().min(10, "Password must be at least 10 characters");
const email = z.string().trim().toLowerCase().email("Enter a valid email");

// Simple in-memory throttle for login attempts (per email, per server instance).
const attempts = new Map<string, { n: number; until: number }>();
function throttled(key: string) {
  const a = attempts.get(key);
  return !!a && a.n >= 5 && a.until > Date.now();
}
function fail(key: string) {
  const a = attempts.get(key) ?? { n: 0, until: 0 };
  attempts.set(key, { n: a.n + 1, until: Date.now() + 15 * 60_000 });
}

export async function registerAction(_: FormState, form: FormData): Promise<FormState> {
  const db = await getDb();
  const inviteToken = String(form.get("invite") ?? "");
  const bootstrap = !(await hasAnyUser());
  const invite = inviteToken ? await findInvite(inviteToken) : null;
  if (!bootstrap && !invite) return { error: "Registration is invite-only. Ask the Admin for an invite link." };

  const parsed = z.object({ name: z.string().trim().min(1, "Enter your name"), email, password }).safeParse({
    name: form.get("name"), email: invite ? invite.email : form.get("email"), password: form.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "Passwords don't match" };

  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, parsed.data.email));
  if (exists) return { error: "An account with this email already exists" };

  const [user] = await db.insert(schema.users).values({
    email: parsed.data.email, name: parsed.data.name, passwordHash: await hashPassword(parsed.data.password),
    isAdmin: bootstrap,
    // The invite link was delivered to this address, which proves ownership.
    emailVerifiedAt: invite ? new Date() : null,
  }).returning();
  if (invite) await db.update(schema.invites).set({ usedAt: new Date() }).where(eq(schema.invites.id, invite.id));
  if (!invite) await sendVerificationEmail(user);
  await createSession(user.id, false);
  redirect("/settings?welcome=1");
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ email, password: z.string().min(1) }).safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your email and password" };
  if (throttled(parsed.data.email)) return { error: "Too many attempts. Try again in 15 minutes." };
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email));
  if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    fail(parsed.data.email);
    return { error: "Wrong email or password" };
  }
  attempts.delete(parsed.data.email);
  await createSession(user.id, user.totpEnabled);
  redirect(user.totpEnabled ? "/login/2fa" : "/");
}

export async function twoFactorAction(_: FormState, form: FormData): Promise<FormState> {
  const s = await getSession();
  if (!s || !s.session.pending2fa) redirect("/login");
  const key = `2fa:${s.user.id}`;
  if (throttled(key)) return { error: "Too many attempts. Try again in 15 minutes." };
  if (!s.user.totpSecret || !verifyTotp(decrypt(s.user.totpSecret), String(form.get("code") ?? ""))) {
    fail(key);
    return { error: "That code didn't work" };
  }
  const db = await getDb();
  await db.delete(schema.sessions).where(eq(schema.sessions.id, s.session.id));
  await createSession(s.user.id, false);
  redirect("/");
}

export async function logoutAction() {
  await destroySession();
  redirect("/login");
}

export async function forgotAction(_: FormState, form: FormData): Promise<FormState> {
  const parsed = email.safeParse(form.get("email"));
  if (parsed.success) {
    const db = await getDb();
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data));
    if (user) await sendResetEmail(user);
  }
  // Same answer either way, so the form doesn't reveal who has an account.
  return { ok: "If that email has an account, a reset link is on its way." };
}

export async function resetAction(_: FormState, form: FormData): Promise<FormState> {
  const p = password.safeParse(form.get("password"));
  if (!p.success) return { error: p.error.issues[0].message };
  if (form.get("password") !== form.get("confirm")) return { error: "Passwords don't match" };
  const userId = await consumeToken(String(form.get("token") ?? ""), "reset_password");
  if (!userId) return { error: "This reset link is invalid or has expired" };
  const db = await getDb();
  await db.update(schema.users).set({ passwordHash: await hashPassword(p.data) }).where(eq(schema.users.id, userId));
  await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, userId))); // sign out everywhere
  redirect("/login?reset=1");
}

export async function resendVerificationAction() {
  const s = await getSession();
  if (s && !s.user.emailVerifiedAt) await sendVerificationEmail(s.user);
}
