"use client";

import { useEffect, useState, useTransition } from "react";
import { useToast } from "./toast";

/**
 * Runs a (bound) server action from a button, with a pending state and a toast.
 * `confirm` turns it into a two-step button ("Delete" → "Sure?") instead of a browser dialog.
 */
export function ActionButton({
  action, children, className = "btn-secondary btn-sm", success, confirm, title,
}: {
  action: () => Promise<unknown>;
  children: React.ReactNode;
  className?: string;
  success?: string;
  confirm?: string;
  title?: string;
}) {
  const [pending, start] = useTransition();
  const [arming, setArming] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!arming) return;
    const t = setTimeout(() => setArming(false), 3000);
    return () => clearTimeout(t);
  }, [arming]);

  const run = () => {
    if (confirm && !arming) return setArming(true);
    setArming(false);
    start(async () => {
      try {
        const r = await action();
        const err = r && typeof r === "object" && "error" in r ? (r as { error?: string }).error : undefined;
        if (err) toast({ title: err, tone: "error" });
        else if (success) toast({ title: success, tone: "success" });
      } catch {
        toast({ title: "Something went wrong", tone: "error" });
      }
    });
  };

  return (
    <button type="button" onClick={run} disabled={pending} title={title}
      className={`${className} ${arming ? "!bg-rose-600 !text-white !border-rose-600" : ""}`}>
      {pending ? <Spinner /> : arming ? confirm : children}
    </button>
  );
}

export function Spinner({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return <span className={`inline-block animate-spin rounded-full border-2 border-current border-r-transparent ${className}`} aria-label="Loading" />;
}
