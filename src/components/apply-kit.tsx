"use client";

import { useEffect, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { applyKitAction } from "@/app/(app)/actions";
import type { ApplyKit } from "@/db/schema";
import { Spinner } from "./action-button";
import { CopyButton } from "./copy-button";
import { IconSpark, IconX } from "./icons";

/** The Apply Kit for one Job, in a dialog: tailored cover letter, pitch, fit, gaps and ready answers — each one copyable. */
export function ApplyKitDialog({ jobId, title, company, onClose }: { jobId: string; title: string; company: string; onClose: () => void }) {
  const [kit, setKit] = useState<ApplyKit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = (refresh = false) => start(async () => {
    setError(null);
    const r = await applyKitAction(jobId, refresh);
    if (r.kit) setKit(r.kit);
    else setError(r.error ?? "Something went wrong");
  });

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/40 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-label="Apply Kit" className="card flex max-h-[88vh] w-full max-w-2xl animate-in flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-zinc-100 p-5 dark:border-zinc-800">
          <IconSpark className="mt-1 h-5 w-5 shrink-0 text-accent-500" />
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold tracking-tight">Apply Kit</p>
            <p className="muted truncate text-sm">{title} · {company}</p>
          </div>
          {kit && <button className="btn-ghost btn-sm" disabled={pending} onClick={() => load(true)}>{pending ? <Spinner /> : "↻"} Rewrite</button>}
          <button className="btn-ghost btn-sm" onClick={onClose} aria-label="Close"><IconX className="h-4 w-4" /></button>
        </div>
        <div className="space-y-6 overflow-y-auto p-5">
          {!kit && pending && <p className="muted flex items-center gap-2 text-sm"><Spinner /> Writing a cover letter and answers from your CV and this job…</p>}
          {error && !pending && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
              <span className="min-w-0 flex-1">{error}</span>
              <button className="btn-secondary btn-sm" onClick={() => load(!!kit)}>Try again</button>
            </div>
          )}
          {kit && (
            <>
              <Block title="Cover letter" copy={kit.coverLetter}><p className="whitespace-pre-wrap">{kit.coverLetter}</p></Block>
              <Block title="Two-line pitch" copy={kit.pitch}><p>{kit.pitch}</p></Block>
              <div className="grid gap-4 sm:grid-cols-2">
                <Block title="Why you fit"><ul className="list-disc space-y-1 pl-4">{kit.fitBullets.map((b) => <li key={b}>{b}</li>)}</ul></Block>
                {kit.gaps.length > 0 && <Block title="Gaps to address"><ul className="list-disc space-y-1 pl-4 text-amber-800 dark:text-amber-300">{kit.gaps.map((g) => <li key={g}>{g}</li>)}</ul></Block>}
              </div>
              {kit.answers.map((a) => <Block key={a.question} title={a.question} copy={a.answer}><p className="whitespace-pre-wrap">{a.answer}</p></Block>)}
              <p className="muted text-xs">With the Chrome extension, “Fill” on a Greenhouse, Lever, Ashby, Workable, SmartRecruiters or Recruitee application form types your details and this cover letter in. You review and press Submit; it then tracks the Application for you.</p>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Block({ title, copy, children }: { title: string; copy?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-1.5 flex items-center gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {copy && <CopyButton text={copy} label="Copy" className="btn-ghost btn-sm ml-auto" />}
      </div>
      <div className="rounded-xl bg-zinc-50 px-3.5 py-3 text-[13px] leading-relaxed text-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-200">{children}</div>
    </section>
  );
}
