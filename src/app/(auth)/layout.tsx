export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-full items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-600 text-lg font-bold text-white">J</span>
          <span className="text-lg font-semibold">Job Hunt</span>
        </div>
        <div className="card p-6 shadow-sm">{children}</div>
      </div>
    </main>
  );
}
