"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Spinner } from "./action-button";
import { useToast } from "./toast";

type State = { error?: string; ok?: string } | undefined;

/** A form bound to a server action that returns {error|ok}: errors show inline, successes also toast. */
export function ActionForm({
  action, children, className = "space-y-4", resetOnOk = false, inlineOk = true,
}: {
  action: (state: State, form: FormData) => Promise<State>;
  children: React.ReactNode;
  className?: string;
  resetOnOk?: boolean;
  inlineOk?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const toast = useToast();
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) {
      toast({ title: state.ok.length > 90 ? "Done" : state.ok, tone: "success" });
      if (resetOnOk) ref.current?.reset();
    }
  }, [state, toast, resetOnOk]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {children}
      {state?.error && <p className="w-full animate-in rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{state.error}</p>}
      {state?.ok && inlineOk && state.ok.length > 90 && <p className="w-full animate-in break-all rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">{state.ok}</p>}
    </form>
  );
}

export function Submit({ children, className = "btn-primary w-full" }: { children: React.ReactNode; className?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={className}>{pending ? <Spinner /> : children}</button>;
}

export function Field({ label, hint, ...props }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input className="input" {...props} />
      {hint && <span className="muted mt-1 block text-xs">{hint}</span>}
    </label>
  );
}
