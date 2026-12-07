import Link from "next/link";
import { ActionForm, Field, Submit } from "@/components/form";
import { forgotAction } from "../actions";

export const metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="h1 mb-1">Forgot password</h1>
      <p className="muted mb-6 text-sm">We'll email you a link to choose a new one.</p>
      <ActionForm action={forgotAction}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Submit>Send reset link</Submit>
      </ActionForm>
      <Link href="/login" className="mt-6 block text-center text-sm text-accent-600 hover:underline">Back to sign in</Link>
    </>
  );
}
