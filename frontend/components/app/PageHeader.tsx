/** Same header style as the Inbox and Dashboard pages, reused by the newer pages. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto max-w-6xl px-8 py-8">
      <div className="pointer-events-none absolute -top-32 right-0 h-72 w-96 rounded-full bg-primary-glow/10 blur-[100px]" />
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="relative mb-8 flex flex-wrap items-end justify-between gap-6">
      <div>
        <h1 className="font-display text-4xl font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm text-fg-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
