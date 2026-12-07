import { ActionForm, Field, Submit } from "@/components/form";
import { resetAction } from "../actions";

export const metadata = { title: "Reset password" };

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  return (
    <>
      <h1 className="h1 mb-6">Choose a new password</h1>
      <ActionForm action={resetAction}>
        <input type="hidden" name="token" value={token} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" minLength={10} required />
        <Submit>Update password</Submit>
      </ActionForm>
    </>
  );
}
