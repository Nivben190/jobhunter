"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { IconBell, IconBoard, IconInsights, IconJobs, IconLogout, IconMoon, IconSearch, IconSettings, IconSun, IconToday } from "./icons";
import { useLiveCounts } from "./live";
import { timeAgo } from "./stage";
import { Avatar, CountPill } from "./ui";

const NAV = [
  { href: "/", label: "Today", icon: IconToday, badge: "review" as const },
  { href: "/applications", label: "Applications", icon: IconBoard },
  { href: "/jobs", label: "Jobs", icon: IconJobs },
  { href: "/insights", label: "Insights", icon: IconInsights },
  { href: "/settings", label: "Settings", icon: IconSettings },
];
const active = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 px-2">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-linear-to-br from-accent-500 to-violet-600 text-base font-bold text-white shadow-md shadow-accent-600/30">J</span>
      <span className="font-semibold tracking-tight">Job Hunt</span>
    </Link>
  );
}

export function Sidebar({ userName, userEmail, paused }: { userName: string; userEmail: string; paused: boolean }) {
  const path = usePathname();
  const { needsReview } = useLiveCounts();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-zinc-200/70 bg-white/70 px-3 py-5 backdrop-blur-xl md:flex dark:border-zinc-800/70 dark:bg-zinc-950/60">
      <div className="mb-8"><Logo /></div>
      <nav className="flex flex-1 flex-col gap-1">
        {NAV.map(({ href, label, icon: Icon, badge }) => {
          const on = active(path, href);
          return (
            <Link key={href} href={href}
              className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${on
                ? "bg-white text-zinc-900 shadow-card ring-1 ring-zinc-200/80 dark:bg-zinc-900 dark:text-white dark:ring-zinc-800"
                : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"}`}>
              {on && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-linear-to-b from-accent-500 to-violet-500" />}
              <Icon className={`h-[18px] w-[18px] ${on ? "text-accent-600 dark:text-accent-400" : ""}`} />
              {label}
              {badge === "review" && <CountPill n={needsReview} tone="amber" />}
            </Link>
          );
        })}
      </nav>
      {paused && <p className="mx-1 mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">Hunt paused 🎉 — enjoy the new role</p>}
      <UserMenu name={userName} email={userEmail} />
    </aside>
  );
}

function UserMenu({ name, email }: { name: string; email: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      {open && (
        <div className="card absolute bottom-full left-0 right-0 mb-2 animate-toast p-1.5 shadow-lift">
          <ThemeToggle full />
          <form action={logoutAction}>
            <button className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10">
              <IconLogout className="h-4 w-4" /> Sign out
            </button>
          </form>
        </div>
      )}
      <button onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left transition hover:bg-zinc-100 dark:hover:bg-zinc-900">
        <Avatar name={name} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          <span className="muted block truncate text-xs">{email}</span>
        </span>
      </button>
    </div>
  );
}

export function TopBar({ userName }: { userName: string }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-zinc-200/60 bg-zinc-50/70 px-4 backdrop-blur-xl md:px-8 dark:border-zinc-800/60 dark:bg-zinc-950/70">
      <div className="md:hidden"><Logo /></div>
      <div className="flex-1" />
      <SearchTrigger />
      <button onClick={() => window.dispatchEvent(new Event("open-command"))} className="btn-ghost p-2 md:hidden" aria-label="Search"><IconSearch /></button>
      <ThemeToggle />
      <Bell />
      <span className="md:hidden"><MobileUser name={userName} /></span>
    </header>
  );
}

function SearchTrigger() {
  return (
    <button onClick={() => window.dispatchEvent(new Event("open-command"))}
      className="hidden h-10 w-72 items-center gap-2 rounded-xl border border-zinc-200 bg-white/80 px-3 text-sm text-zinc-400 shadow-card transition hover:border-zinc-300 md:flex dark:border-zinc-800 dark:bg-zinc-900/80 dark:hover:border-zinc-700">
      <IconSearch className="h-4 w-4" /> Search or jump to…
      <kbd className="ml-auto rounded-md border border-zinc-200 px-1.5 py-0.5 text-[10px] font-medium dark:border-zinc-700">Ctrl K</kbd>
    </button>
  );
}

function MobileUser({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)}><Avatar name={name} size="sm" /></button>
      {open && (
        <div className="card absolute right-0 top-full mt-2 w-44 animate-toast p-1.5 shadow-lift">
          <form action={logoutAction}><button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-rose-600"><IconLogout className="h-4 w-4" />Sign out</button></form>
        </div>
      )}
    </div>
  );
}

export function MobileTabs() {
  const path = usePathname();
  const { needsReview } = useLiveCounts();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-zinc-200/70 bg-white/85 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden dark:border-zinc-800/70 dark:bg-zinc-950/85">
      {NAV.map(({ href, label, icon: Icon, badge }) => {
        const on = active(path, href);
        return (
          <Link key={href} href={href} className={`relative flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${on ? "text-accent-600 dark:text-accent-400" : "text-zinc-500"}`}>
            <Icon className="h-5 w-5" />{label}
            {badge === "review" && needsReview > 0 && <span className="absolute right-[28%] top-1.5 h-2 w-2 rounded-full bg-amber-500" />}
          </Link>
        );
      })}
    </nav>
  );
}

export function ThemeToggle({ full = false }: { full?: boolean }) {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `theme=${next ? "dark" : "light"};path=/;max-age=31536000;samesite=lax`;
  };
  if (full) {
    return (
      <button onClick={toggle} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
        {dark ? <IconSun className="h-4 w-4" /> : <IconMoon className="h-4 w-4" />} {dark ? "Light mode" : "Dark mode"}
      </button>
    );
  }
  return (
    <button onClick={toggle} className="btn-ghost p-2" aria-label="Toggle theme">
      {dark ? <IconSun className="h-[18px] w-[18px]" /> : <IconMoon className="h-[18px] w-[18px]" />}
    </button>
  );
}

type BellItem = { id: string; title: string; body: string | null; url: string | null; createdAt: number; read: boolean };

function Bell() {
  const { unread } = useLiveCounts();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BellItem[] | null>(null);
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, () => setOpen(false));

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      const r = await fetch("/api/notifications", { cache: "no-store" }).then((x) => x.json()).catch(() => null);
      setItems(r?.items ?? []);
      if (unread) { await fetch("/api/notifications", { method: "POST" }); router.refresh(); }
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost relative p-2" aria-label="Notifications" onClick={toggle}>
        <IconBell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-zinc-50 dark:ring-zinc-950">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="card absolute right-0 z-40 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] animate-toast overflow-hidden p-0 shadow-lift">
          <p className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold dark:border-zinc-800">Notifications</p>
          <div className="max-h-[60vh] overflow-y-auto p-1.5">
            {items === null && <div className="space-y-2 p-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-12" />)}</div>}
            {items?.length === 0 && <p className="muted p-6 text-center text-sm">You're all caught up ✨</p>}
            {items?.map((n) => (
              <Link key={n.id} href={n.url ?? "/"} onClick={() => setOpen(false)} className="flex gap-3 rounded-xl px-3 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-accent-500"}`} />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{n.title}</span>
                  {n.body && <span className="muted line-clamp-2 block text-xs">{n.body}</span>}
                  <span className="mt-0.5 block text-[11px] text-zinc-400">{timeAgo(new Date(n.createdAt))}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function useOutside(ref: React.RefObject<HTMLElement | null>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [ref, fn]);
}
