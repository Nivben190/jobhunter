"use client";

import { useState, useTransition } from "react";
import { prepSheetAction } from "@/app/(app)/actions";

export function PrepButton({ interviewId, has }: { interviewId: string; has: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button className="btn-secondary btn-sm" disabled={pending}
        onClick={() => start(async () => { const r = await prepSheetAction(interviewId); setMsg(r?.error ?? null); })}>
        {pending ? "Writing…" : has ? "Regenerate Prep Sheet" : "Generate Prep Sheet"}
      </button>
      {msg && <span className="text-xs text-rose-600">{msg}</span>}
    </span>
  );
}
