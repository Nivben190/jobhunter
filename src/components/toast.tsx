"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useState } from "react";

export type Toast = { id: number; title: string; body?: string | null; href?: string | null; tone?: "default" | "success" | "error" | "alert" };
type Ctx = { toast: (t: Omit<Toast, "id">) => void };

const ToastCtx = createContext<Ctx>({ toast: () => {} });
export const useToast = () => useContext(ToastCtx).toast;

const TONE: Record<NonNullable<Toast["tone"]>, string> = {
  default: "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900",
  success: "bg-zinc-900 text-white dark:bg-white dark:text-zinc-900",
  error: "bg-rose-600 text-white",
  alert: "bg-white text-zinc-900 ring-1 ring-accent-200 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-accent-500/30",
};
const ICON: Record<NonNullable<Toast["tone"]>, string> = { default: "•", success: "✓", error: "!", alert: "🔔" };

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const dismiss = (id: number) => setItems((l) => l.filter((t) => t.id !== id));
  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = Date.now() + Math.random();
    setItems((l) => [...l.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), t.tone === "alert" ? 9000 : 3500);
  }, []);

  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:right-6 md:left-auto md:items-end">
        {items.map((t) => {
          const tone = t.tone ?? "default";
          const inner = (
            <div className="flex items-start gap-3">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${tone === "alert" ? "bg-accent-50 dark:bg-accent-500/15" : "bg-white/15"}`}>{ICON[tone]}</span>
              <div className="min-w-0">
                <p className="text-sm font-medium">{t.title}</p>
                {t.body && <p className={`mt-0.5 line-clamp-2 text-xs ${tone === "alert" ? "muted" : "opacity-75"}`}>{t.body}</p>}
              </div>
            </div>
          );
          return (
            <div key={t.id} className={`pointer-events-auto w-full max-w-sm animate-toast rounded-2xl px-4 py-3 shadow-lift ${TONE[tone]}`}>
              {t.href ? <Link href={t.href} onClick={() => dismiss(t.id)}>{inner}</Link> : <button className="w-full text-left" onClick={() => dismiss(t.id)}>{inner}</button>}
            </div>
          );
        })}
      </div>
    </ToastCtx.Provider>
  );
}
