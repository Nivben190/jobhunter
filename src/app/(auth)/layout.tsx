export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-full lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-linear-to-br from-accent-600 via-violet-600 to-fuchsia-600 p-12 text-white lg:flex lg:flex-col">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-fuchsia-300/20 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 text-lg font-bold backdrop-blur">J</span>
          <span className="text-lg font-semibold">Job Hunt</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">Your whole job search,<br />in one calm place.</h2>
          <ul className="mt-8 space-y-3 text-sm text-white/85">
            <li className="flex gap-3"><span>📬</span> Every employer email tracked automatically</li>
            <li className="flex gap-3"><span>🔗</span> LinkedIn & MyGreenhouse synced in the background</li>
            <li className="flex gap-3"><span>✨</span> Daily Picks scored against your CV</li>
            <li className="flex gap-3"><span>🔔</span> Interview invites the moment they land</li>
          </ul>
        </div>
      </div>
      <div className="app-bg flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm animate-in">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-linear-to-br from-accent-500 to-violet-600 text-lg font-bold text-white">J</span>
            <span className="text-lg font-semibold">Job Hunt</span>
          </div>
          <div className="card p-7 shadow-lift">{children}</div>
        </div>
      </div>
    </main>
  );
}
