import { ActionForm, Field, Submit } from "@/components/form";
import { twoFactorAction } from "../../actions";

export const metadata = { title: "Two-factor code" };

export default function TwoFactorPage() {
  return (
    <>
      <h1 className="h1 mb-1">Two-factor code</h1>
      <p className="muted mb-6 text-sm">Enter the 6-digit code from your authenticator app.</p>
      <ActionForm action={twoFactorAction}>
        <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" autoFocus required />
        <Submit>Verify</Submit>
      </ActionForm>
    </>
  );
}
