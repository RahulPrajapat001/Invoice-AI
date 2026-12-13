"use client";
import clsx from "clsx";
import { motion } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BarChart3, Cpu, Download, FileOutput, GitCompareArrows, Home, Inbox, MessageSquareText, Store } from "lucide-react";
import { api } from "@/lib/api";
import { Logo } from "./Logo";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { href: "/app", label: "Inbox", icon: Inbox },
  { href: "/app/dashboard", label: "Dashboard", icon: BarChart3 },
];

const TOOLS = [
  { href: "/app/ask", label: "Ask your books", icon: MessageSquareText },
  { href: "/app/reconcile", label: "GSTR-2B match", icon: GitCompareArrows },
  { href: "/app/vendors", label: "Vendors", icon: Store },
  { href: "/app/tally", label: "Tally export", icon: FileOutput },
];

export function Sidebar() {
  const path = usePathname();
  const [provider, setProvider] = useState<string | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [database, setDatabase] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [review, setReview] = useState<number | null>(null);

  useEffect(() => {
    const load = () => {
      api.health().then((h) => { setProvider(h.provider); setModel(h.model); setDatabase(h.database); setOffline(false); }).catch(() => setOffline(true));
      api.stats().then((s) => setReview(s.by_status.needs_review ?? 0)).catch(() => {});
    };
    load();
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-border bg-bg-2/80 px-4 py-6 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2 px-2">
        <Logo href="/" />
        <ThemeToggle />
      </div>
      <p className="label mt-8 px-3">Workspace</p>
      <nav className="space-y-1">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/app" ? path === "/app" || path.startsWith("/app/invoices") : path.startsWith(href);
          return (
            <Link key={href} href={href}
              className={clsx("relative flex items-center gap-3 rounded-[11px] px-3 py-2.5 text-sm font-semibold transition-colors",
                active ? "text-fg" : "text-fg-muted hover:bg-surface hover:text-fg")}>
              {active && (
                <motion.span layoutId="nav-active" className="absolute inset-0 rounded-[11px] border border-primary/40 bg-primary-soft shadow-glow"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }} />
              )}
              <Icon size={17} strokeWidth={1.9} className={clsx("relative", active && "text-primary")} />
              <span className="relative flex-1">{label}</span>
              {label === "Inbox" && review ? (
                <span className="num relative rounded-full bg-bad px-2 py-0.5 text-[11px] font-bold text-white">{review}</span>
              ) : null}
            </Link>
          );
        })}
        <p className="label !mt-6 px-3">Tools</p>
        {TOOLS.map(({ href, label, icon: Icon }) => {
          const active = path.startsWith(href);
          return (
            <Link key={href} href={href}
              className={clsx("relative flex items-center gap-3 rounded-[11px] px-3 py-2.5 text-sm font-semibold transition-colors",
                active ? "text-fg" : "text-fg-muted hover:bg-surface hover:text-fg")}>
              {active && (
                <motion.span layoutId="nav-active" className="absolute inset-0 rounded-[11px] border border-primary/40 bg-primary-soft shadow-glow"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }} />
              )}
              <Icon size={17} strokeWidth={1.9} className={clsx("relative", active && "text-primary")} />
              <span className="relative flex-1">{label}</span>
            </Link>
          );
        })}
        <p className="label !mt-6 px-3">More</p>
        <a href={api.exportUrl("approved")}
          className="flex items-center gap-3 rounded-[11px] px-3 py-2.5 text-sm font-semibold text-fg-muted transition-colors hover:bg-surface hover:text-fg">
          <Download size={17} strokeWidth={1.9} /> Export to Excel
        </a>
        <Link href="/" className="flex items-center gap-3 rounded-[11px] px-3 py-2.5 text-sm font-semibold text-fg-muted transition-colors hover:bg-surface hover:text-fg">
          <Home size={17} strokeWidth={1.9} /> Website
        </Link>
      </nav>

      <div className="mt-auto rounded-lg border border-border bg-surface/80 p-4">
        {offline ? (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold text-bad"><span className="h-2 w-2 rounded-full bg-bad" /> Server not reachable</p>
            <p className="mt-1.5 text-xs leading-relaxed text-fg-subtle">Check that <code className="num text-fg-muted">npm run dev</code> is running, or the database settings.</p>
          </>
        ) : (
          <>
            <p className="label !mb-1 flex items-center gap-1.5"><Cpu size={12} /> Reader</p>
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-ok" />
              </span>
              {provider === "demo" ? "Demo mode" : provider === "gemini" ? "Gemini" : provider === "anthropic" ? "Claude" : provider === "openai" ? "OpenAI" : "Connecting…"}
            </p>
            {provider === "demo" && <p className="mt-1 text-xs text-fg-subtle">No AI key; reads sample invoices only.</p>}
            {provider && provider !== "demo" && model && <p className="num mt-1 truncate text-xs text-fg-subtle">{model}</p>}
            {database === "local" && <p className="mt-1 text-xs text-fg-subtle">Local database (.data)</p>}
          </>
        )}
      </div>
    </aside>
  );
}
