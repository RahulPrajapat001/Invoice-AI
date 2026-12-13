"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mail, Search, Upload } from "lucide-react";
import { Stamp } from "@/components/Stamp";
import { UploadDrop } from "@/components/UploadDrop";
import { IllustrationSlot } from "@/components/illustrations/IllustrationSlot";
import { api, InvoiceSummary, rupees, shortDate } from "@/lib/api";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "needs_review", label: "Check" },
  { key: "approved", label: "Verified" },
  { key: "processing", label: "Reading" },
  { key: "failed", label: "Failed" },
  { key: "rejected", label: "Rejected" },
];

export default function InboxPage() {
  const router = useRouter();
  const [all, setAll] = useState<InvoiceSummary[] | null>(null);
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.list({ q: q || undefined })
      .then((r) => { setAll(r.items); setError(null); })
      .catch((e) => setError(e.message));
  }, [q]);

  useEffect(() => { load(); }, [load]);

  // No background worker on Vercel: while anything is queued, ask the server to process it.
  // Each call handles a few invoices (~45 s max) and returns; we call again until the queue is empty.
  const running = useRef(false);
  const waitUntil = useRef(0); // after a free-tier rate limit, pause before asking again
  const [jobError, setJobError] = useState<string | null>(null);
  useEffect(() => {
    if (!all || running.current || Date.now() < waitUntil.current || !all.some((i) => i.status === "queued")) return;
    running.current = true;
    api.runJobs()
      .then((r) => {
        waitUntil.current = Date.now() + (r.retry_after_ms || 0);
        // Per-invoice problems show in their row; only "please wait" (free-tier limit) goes in the banner
        setJobError(r.processed.find((p) => p.rate_limited)?.error ?? null);
      })
      .catch((e) => setJobError((e as Error).message))
      .finally(() => { running.current = false; load(); });
  }, [all, load]);

  // Poll quickly while invoices are being read, slowly otherwise
  const busy = all?.some((i) => i.status === "queued" || i.status === "processing");
  useEffect(() => {
    const t = setInterval(load, busy ? 1500 : 8000);
    return () => clearInterval(t);
  }, [load, busy]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all?.length ?? 0 };
    all?.forEach((i) => {
      const k = i.status === "queued" ? "processing" : i.status;
      c[k] = (c[k] ?? 0) + 1;
    });
    return c;
  }, [all]);

  const rows = useMemo(() => {
    if (!all) return [];
    if (filter === "all") return all;
    if (filter === "processing") return all.filter((i) => i.status === "processing" || i.status === "queued");
    return all.filter((i) => i.status === filter);
  }, [all, filter]);

  return (
    <div className="relative mx-auto max-w-6xl px-8 py-8">
      <div className="pointer-events-none absolute -top-32 right-0 h-72 w-96 rounded-full bg-primary-glow/10 blur-[100px]" />
      <header className="mb-6 flex items-end justify-between gap-6">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Inbox</h1>
          <p className="mt-2 text-sm text-fg-muted">
            {counts.needs_review ? (
              <>
                <span className="font-medium text-bad">{counts.needs_review} need a look.</span> Everything else is filed.
              </>
            ) : all?.length ? "Nothing needs your attention." : "Your invoices will appear here."}
          </p>
        </div>
        <div className="relative w-72">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Vendor, invoice no, GSTIN"
            className="field py-2 pl-9"
          />
        </div>
      </header>

      <UploadDrop onUploaded={load} />

      <div className="mt-8 flex items-center gap-1 border-b border-border">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={clsx(
              "relative px-3 pb-2.5 pt-1 text-sm transition-colors",
              filter === f.key ? "text-fg" : "text-fg-subtle hover:text-fg-muted",
            )}
          >
            {f.label}
            {counts[f.key] ? <span className="num ml-1.5 text-xs text-fg-subtle">{counts[f.key]}</span> : null}
            {filter === f.key && <motion.span layoutId="tab" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-brand-gradient" />}
          </button>
        ))}
      </div>

      {jobError && (
        <p className="mt-6 rounded border border-warn/40 bg-warn-bg px-4 py-3 text-sm text-warn">{jobError}</p>
      )}

      {error && (
        <p className="mt-6 rounded border border-bad/40 bg-bad-bg px-4 py-3 text-sm text-bad">
          Could not reach the backend: {error}
        </p>
      )}

      {all === null && !error ? (
        <div className="mt-2 space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded bg-surface-2" />
          ))}
        </div>
      ) : rows.length === 0 && !error ? (
        <EmptyState filtered={filter !== "all" || !!q} />
      ) : (
        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-surface/60"><table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-bg-2/60 text-left text-[11px] uppercase tracking-[0.1em] text-fg-subtle">
              <th className="py-3 pl-5 font-semibold">Vendor</th>
              <th className="py-3 font-semibold">Invoice no</th>
              <th className="py-3 font-semibold">Date</th>
              <th className="py-3 pr-6 text-right font-semibold">Total</th>
              <th className="py-3 font-semibold">Status</th>
              <th className="py-3 font-semibold">Note</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {rows.map((inv) => (
                <motion.tr
                  key={inv.id}
                  layout
                  initial={{ opacity: 0, backgroundColor: "rgba(54,81,212,0.10)" }}
                  animate={{ opacity: 1, backgroundColor: "rgba(54,81,212,0)" }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.6 }}
                  onClick={() => router.push(`/app/invoices/${inv.id}`)}
                  className="cursor-pointer border-t border-border/80 hover:!bg-surface/70"
                >
                  <td className="max-w-[240px] py-3.5 pl-5">
                    <div className="flex items-center gap-2">
                      {inv.source === "email" ? <Mail size={13} className="shrink-0 text-fg-subtle" /> : <Upload size={13} className="shrink-0 text-fg-subtle" />}
                      <span className="truncate font-semibold">{inv.vendor_name ?? inv.original_filename}</span>
                    </div>
                  </td>
                  <td className="num py-3.5 text-[13px] text-fg-muted">{inv.invoice_number ?? "—"}</td>
                  <td className="py-3.5 text-fg-muted">{shortDate(inv.invoice_date)}</td>
                  <td className="num py-3.5 pr-6 text-right">{rupees(inv.total)}</td>
                  <td className="py-3.5"><Stamp status={inv.status} /></td>
                  <td className="max-w-[260px] truncate py-3.5 text-[13px] text-fg-subtle">
                    {inv.issues.length ? (
                      <span className="text-bad">
                        {inv.issues[0]}
                        {inv.issues.length > 1 ? ` (+${inv.issues.length - 1})` : ""}
                      </span>
                    ) : inv.status === "approved" ? "All checks passed" : ""}
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table></div>
      )}
    </div>
  );
}

function EmptyState({ filtered }: { filtered: boolean }) {
  return (
    <div className="mt-16 flex flex-col items-center text-center">
      <IllustrationSlot name="emptyInbox" className="w-[220px]" />
      <p className="mt-5 font-display text-2xl font-bold">{filtered ? "Nothing here." : "No invoices yet."}</p>
      <p className="mt-1 max-w-sm text-sm text-fg-muted">
        {filtered
          ? "Try another filter or search."
          : "Drop a few PDFs above. Try the files in the samples folder to see every kind of check."}
      </p>
    </div>
  );
}
