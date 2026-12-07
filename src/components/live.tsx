"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useToast } from "./toast";

type Counts = { unread: number; needsReview: number };
const LiveCtx = createContext<Counts>({ unread: 0, needsReview: 0 });
export const useLiveCounts = () => useContext(LiveCtx);

const ALERT_KINDS = new Set(["interview", "offer", "recruiter_outreach", "hot_job"]);
const POLL_MS = 15_000;

/**
 * Keeps the UI current without reloads: polls /api/live while the tab is visible (and on focus),
 * toasts new Alerts, updates badge counts and re-renders server data when anything changed.
 */
export function LiveProvider({ initial, children }: { initial: Counts; children: React.ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const [counts, setCounts] = useState<Counts>(initial);
  const since = useRef(Date.now());
  const version = useRef<number | null>(null);

  useEffect(() => setCounts(initial), [initial.unread, initial.needsReview]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      if (document.visibilityState !== "visible") return schedule();
      try {
        const res = await fetch(`/api/live?since=${since.current}`, { cache: "no-store" });
        if (res.ok) {
          const d = (await res.json()) as {
            now: number; unread: number; needsReview: number; version: number;
            notifications: { id: string; kind: string; title: string; body: string | null; url: string | null; createdAt: number }[];
          };
          since.current = d.now;
          setCounts({ unread: d.unread, needsReview: d.needsReview });
          for (const n of d.notifications.slice(0, 3).reverse()) {
            toast({ title: n.title, body: n.body, href: n.url, tone: ALERT_KINDS.has(n.kind) ? "alert" : "default" });
          }
          if (version.current !== null && d.version !== version.current) router.refresh();
          version.current = d.version;
        }
      } catch { /* offline — try again next tick */ }
      schedule();
    };
    const schedule = () => { if (!stopped) timer = setTimeout(tick, POLL_MS); };
    const onFocus = () => { clearTimeout(timer); void tick(); };

    void tick();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [router, toast]);

  return <LiveCtx.Provider value={counts}>{children}</LiveCtx.Provider>;
}
