import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { findInvite, hasAnyUser } from "@/server/auth";
import { registerAction } from "../actions";

export const metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const { invite: token } = await searchParams;
  const bootstrap = !(await hasAnyUser());
  const invite = token ? await findInvite(token) : null;

  if (!bootstrap && !invite) {
    return (
      <>
        <h1 className="h1 mb-2">Invite-only</h1>
        <p className="muted text-sm">
          {token ? "This invite link is invalid, already used, or expired." : "This is a private job-hunt tracker. You need an invite link from the Admin to create an account."}
        </p>
        <Link href="/login" className="btn-secondary mt-6 w-full">Back to sign in</Link>
      </>
    );
  }

  return (
    <>
      <h1 className="h1 mb-1">{bootstrap ? "Set up Job Hunt" : "Create your account"}</h1>
      <p className="muted mb-6 text-sm">
        {bootstrap ? "You're the first user, so you'll be the Admin. You can invite friends later." : "Your data is visible only to you."}
      </p>
      <ActionForm action={registerAction}>
        {token && <input type="hidden" name="invite" value={token} />}
        <Field label="Name" name="name" autoComplete="name" required />
        {invite ? (
          <Field label="Email" name="email" type="email" value={invite.email} readOnly />
        ) : (
          <Field label="Email" name="email" type="email" autoComplete="email" required />
        )}
        <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        <Submit>Create account</Submit>
      </ActionForm>
    </>
  );
}
