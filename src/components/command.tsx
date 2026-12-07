"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { IconBoard, IconInsights, IconJobs, IconPlus, IconSearch, IconSettings, IconToday } from "./icons";
import { STAGE_LABEL } from "@/domain/stages";
import type { Stage } from "@/db/schema";

type Item = { id: string; label: string; hint?: string; icon?: React.ReactNode; run: () => void; group: string };

/** Ctrl/⌘+K: jump anywhere, search Applications & Jobs, quick actions. */
export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [results, setResults] = useState<{ applications: { id: string; title: string; company: string; stage: Stage }[]; jobs: { id: string; title: string; company: string; score: number | null }[] }>({ applications: [], jobs: [] });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-command", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("open-command", onOpen); };
  }, []);

  useEffect(() => { if (open) { setQ(""); setSel(0); setTimeout(() => input.current?.focus(), 10); } }, [open]);

  useEffect(() => {
    if (q.trim().length < 2) { setResults({ applications: [], jobs: [] }); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/search?q=${encodeURIComponent(q)}`).then((x) => x.json()).catch(() => null);
      if (r && !r.error) setResults(r);
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  const go = (href: string) => () => { setOpen(false); router.push(href); };
  const items = useMemo<Item[]>(() => {
    const nav: Item[] = [
      { id: "n1", group: "Go to", label: "Today", icon: <IconToday className="h-4 w-4" />, run: go("/") },
      { id: "n2", group: "Go to", label: "Applications", icon: <IconBoard className="h-4 w-4" />, run: go("/applications") },
      { id: "n3", group: "Go to", label: "Jobs", icon: <IconJobs className="h-4 w-4" />, run: go("/jobs") },
      { id: "n4", group: "Go to", label: "Insights", icon: <IconInsights className="h-4 w-4" />, run: go("/insights") },
      { id: "n5", group: "Go to", label: "Settings", icon: <IconSettings className="h-4 w-4" />, run: go("/settings") },
      { id: "a1", group: "Actions", label: "Add an Application", icon: <IconPlus className="h-4 w-4" />, run: go("/applications?add=1") },
      { id: "a2", group: "Actions", label: "Watch a company", icon: <IconPlus className="h-4 w-4" />, run: go("/jobs#watched") },
      { id: "a3", group: "Actions", label: "Edit Search Profile & CV", icon: <IconSettings className="h-4 w-4" />, run: go("/settings#profile") },
    ];
    const s = q.toLowerCase().trim();
    const filtered = s ? nav.filter((i) => i.label.toLowerCase().includes(s)) : nav;
    return [
      ...results.applications.map((a) => ({ id: `app-${a.id}`, group: "Applications", label: `${a.company} · ${a.title}`, hint: STAGE_LABEL[a.stage], run: go(`/applications?open=${a.id}`) })),
      ...results.jobs.map((j) => ({ id: `job-${j.id}`, group: "Jobs", label: `${j.company} · ${j.title}`, hint: j.score != null ? `${j.score} match` : undefined, run: go(`/jobs?open=${j.id}`) })),
      ...filtered,
    ];
  }, [q, results]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setSel(0), [items.length]);
  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    if (e.key === "Enter" && items[sel]) { e.preventDefault(); items[sel].run(); }
  };

  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-zinc-950/30 px-4 pt-[12vh] backdrop-blur-sm" onClick={() => setOpen(false)}>
      <div className="card w-full max-w-xl animate-toast overflow-hidden shadow-lift" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-800">
          <IconSearch className="h-4 w-4 text-zinc-400" />
          <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown}
            placeholder="Search applications, jobs, or jump to…" className="h-13 w-full bg-transparent text-sm outline-none" />
          <kbd className="chip">Esc</kbd>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-2">
          {items.length === 0 && <p className="muted p-6 text-center text-sm">No matches</p>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? (lastGroup = it.group) : null;
            return (
              <div key={it.id}>
                {header && <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">{header}</p>}
                <button onMouseEnter={() => setSel(i)} onClick={it.run}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${i === sel ? "bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-100" : ""}`}>
                  <span className="text-zinc-400">{it.icon ?? "↳"}</span>
                  <span className="flex-1 truncate">{it.label}</span>
                  {it.hint && <span className="muted text-xs">{it.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

