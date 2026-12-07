import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, Submit } from "@/components/form";
import { hasAnyUser } from "@/server/auth";
import { loginAction } from "../actions";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  if (!(await hasAnyUser())) redirect("/register");
  const { reset } = await searchParams;
  return (
    <>
      <h1 className="h1 mb-1">Welcome back</h1>
      <p className="muted mb-6 text-sm">Sign in to your job hunt.</p>
      {reset && <p className="mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">Password updated. Sign in with your new password.</p>}
      <ActionForm action={loginAction}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <Submit>Sign in</Submit>
      </ActionForm>
      <div className="mt-6 flex justify-between text-sm">
        <Link href="/forgot" className="text-accent-600 hover:underline">Forgot password?</Link>
        <span className="muted">Invite-only</span>
      </div>
    </>
  );
}
