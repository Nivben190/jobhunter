/** Presentational building blocks shared by every screen (server-safe). */

export function PageHeader({ title, subtitle, actions }: { title: React.ReactNode; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-3">
      <div className="mr-auto min-w-0">
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="muted mt-1 text-sm">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, icon, action, children, className = "" }: { title: React.ReactNode; icon?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`animate-in ${className}`}>
      <div className="mb-3 flex items-center gap-2">
        {icon && <span className="text-accent-500">{icon}</span>}
        <h2 className="h2">{title}</h2>
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-linear-to-br from-accent-50 to-violet-50 text-accent-600 dark:from-accent-500/10 dark:to-violet-500/10 dark:text-accent-400">
        {icon}
      </div>
      <p className="font-medium">{title}</p>
      {body && <p className="muted mt-1 max-w-md text-sm">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Kpi({ label, value, hint, accent = false }: { label: string; value: React.ReactNode; hint?: React.ReactNode; accent?: boolean }) {
  return (
    <div className={`card p-4 ${accent ? "bg-linear-to-br from-accent-500 to-violet-600 text-white dark:from-accent-600 dark:to-violet-700 border-transparent" : ""}`}>
      <p className={`text-xs font-medium ${accent ? "text-white/80" : "muted"}`}>{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className={`mt-0.5 text-[11px] ${accent ? "text-white/70" : "muted"}`}>{hint}</p>}
    </div>
  );
}

const AVATAR_GRADIENTS = [
  "from-indigo-500 to-violet-500", "from-sky-500 to-cyan-500", "from-emerald-500 to-teal-500", "from-amber-500 to-orange-500",
  "from-rose-500 to-pink-500", "from-fuchsia-500 to-purple-500", "from-blue-600 to-indigo-600", "from-teal-500 to-green-600",
];

/** Deterministic colourful initials — no third-party logo service sees your companies. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/);
  const initials = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const dims = size === "sm" ? "h-7 w-7 text-[10px] rounded-lg" : size === "lg" ? "h-12 w-12 text-base rounded-2xl" : "h-10 w-10 text-xs rounded-xl";
  return (
    <span className={`grid shrink-0 place-items-center bg-linear-to-br font-semibold text-white shadow-sm ${dims} ${AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length]}`} aria-hidden>
      {initials}
    </span>
  );
}

export function Badge({ children, tone = "zinc" }: { children: React.ReactNode; tone?: "zinc" | "accent" | "rose" | "amber" | "emerald" }) {
  const t = {
    zinc: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
    accent: "bg-accent-50 text-accent-700 dark:bg-accent-500/15 dark:text-accent-200",
    rose: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    amber: "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${t}`}>{children}</span>;
}

export function CountPill({ n, tone = "accent" }: { n: number; tone?: "accent" | "amber" | "rose" }) {
  if (!n) return null;
  const t = { accent: "bg-accent-600 text-white", amber: "bg-amber-500 text-white", rose: "bg-rose-500 text-white" }[tone];
  return <span className={`ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-bold tabular-nums ${t}`}>{n > 99 ? "99+" : n}</span>;
}
