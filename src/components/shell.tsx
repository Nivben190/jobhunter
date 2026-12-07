"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconBell, IconBoard, IconInsights, IconJobs, IconMoon, IconSettings, IconSun, IconToday } from "./icons";
import { timeAgo } from "./stage";

const NAV = [
  { href: "/", label: "Today", icon: IconToday },
  { href: "/applications", label: "Applications", icon: IconBoard },
  { href: "/jobs", label: "Jobs", icon: IconJobs },
  { href: "/insights", label: "Insights", icon: IconInsights },
  { href: "/settings", label: "Settings", icon: IconSettings },
];

const active = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function Sidebar({ userName, paused }: { userName: string; paused: boolean }) {
  const path = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-zinc-200 bg-white px-3 py-5 md:flex dark:border-zinc-800 dark:bg-zinc-900">
      <Link href="/" className="mb-8 flex items-center gap-2 px-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent-600 font-bold text-white">J</span>
        <span className="font-semibold">Job Hunt</span>
      </Link>
      <nav className="flex flex-1 flex-col gap-0.5">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${active(path, href)
              ? "bg-accent-50 text-accent-700 dark:bg-accent-500/10 dark:text-accent-100"
              : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"}`}>
            <Icon className="h-[18px] w-[18px]" />{label}
          </Link>
        ))}
      </nav>
      {paused && <p className="mx-2 mb-3 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800 dark:bg-green-950/50 dark:text-green-300">Hunt paused 🎉</p>}
      <div className="flex items-center justify-between px-2 text-sm">
        <span className="truncate text-zinc-500">{userName}</span>
        <ThemeToggle />
      </div>
    </aside>
  );
}

export function MobileTabs() {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-zinc-800 dark:bg-zinc-900/95">
      {NAV.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active(path, href) ? "text-accent-600" : "text-zinc-500"}`}>
          <Icon className="h-5 w-5" />{label}
        </Link>
      ))}
    </nav>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `theme=${next ? "dark" : "light"};path=/;max-age=31536000;samesite=lax`;
  };
  return (
    <button onClick={toggle} className="btn-ghost p-2" aria-label="Toggle theme">
      {dark ? <IconSun className="h-4 w-4" /> : <IconMoon className="h-4 w-4" />}
    </button>
  );
}

export type BellItem = { id: string; title: string; body: string | null; url: string | null; createdAt: string; read: boolean };

export function Bell({ items, unread, markRead }: { items: BellItem[]; unread: number; markRead: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost relative p-2" aria-label="Notifications"
        onClick={() => { setOpen(!open); if (!open && unread) void markRead(); }}>
        <IconBell />
        {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread}</span>}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 max-h-[70vh] w-80 overflow-y-auto p-1 shadow-lg">
          {items.length === 0 && <p className="muted p-4 text-center text-sm">Nothing yet</p>}
          {items.map((n) => (
            <Link key={n.id} href={n.url ?? "/"} onClick={() => setOpen(false)} className="block rounded-lg px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800">
              <div className="flex items-start gap-2">
                {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent-500" />}
                <div className="min-w-0">
                  <p className="text-sm font-medium">{n.title}</p>
                  {n.body && <p className="muted line-clamp-2 text-xs">{n.body}</p>}
                  <p className="mt-0.5 text-[11px] text-zinc-400">{timeAgo(n.createdAt)}</p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
