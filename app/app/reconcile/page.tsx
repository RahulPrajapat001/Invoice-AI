"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileQuestion, GitCompareArrows, Upload } from "lucide-react";
import { PageHeader, PageShell } from "@/components/app/PageHeader";
import { IllustrationSlot } from "@/components/illustrations/IllustrationSlot";
import { api, ReconRun, ReconStatus, rupees, shortDate } from "@/lib/api";

const STATUS: Record<ReconStatus, { label: string; cls: string; dot: string }> = {
  mismatch: { label: "Mismatch", cls: "text-warn bg-warn-bg border-warn/30", dot: "bg-warn" },
  missing_in_2b: { label: "Missing in 2B", cls: "text-bad bg-bad-bg border-bad/30", dot: "bg-bad" },
  missing_in_books: { label: "Missing in books", cls: "text-info bg-info-bg border-info/30", dot: "bg-info" },
  matched: { label: "Matched", cls: "text-ok bg-ok-bg border-ok/30", dot: "bg-ok" },
};

export default function ReconcilePage() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [period, setPeriod] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [run, setRun] = useState<ReconRun | null>(null);
  const [runs, setRuns] = useState<Omit<ReconRun, "rows">[]>([]);
  const [filter, setFilter] = useState<ReconStatus | "all">("all");

  const loadRuns = () => api.reconRuns().then((r) => {
    setRuns(r);
    if (r.length && !run) api.reconRun(r[0].id).then(setRun).catch(() => {});
  }).catch(() => {});
  useEffect(() => { loadRuns(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function match() {
    if (!file) { setErr("Choose your GSTR-2B file first (.json or .xlsx)."); return; }
    setBusy(true);
    setErr(null);
    try {
      const r = await api.reconUpload(file, period || undefined);
      setRun(r);
      setFilter("all");
      loadRuns();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows = useMemo(() => (run ? run.rows.filter((r) => filter === "all" || r.status === filter) : []), [run, filter]);
  const s = run?.summary;

  return (
    <PageShell>
      <PageHeader
        title="GSTR-2B reconciliation"
        subtitle="Download GSTR-2B from the GST portal (Returns › GSTR-2B), upload it here, and see which invoices your suppliers have filed. Input tax credit can only be claimed for invoices that appear in 2B."
        actions={run && <a href={api.reconExportUrl(run.id)} className="btn-ghost"><Download size={15} /> Export to Excel</a>}
      />

      {/* Upload */}
      <section className="card relative overflow-hidden p-6">
        <div className="pointer-events-none absolute -left-20 top-1/2 h-48 w-48 -translate-y-1/2 rounded-full bg-primary-glow/20 blur-3xl" />
        <div className="relative flex flex-wrap items-end gap-4">
          <button type="button" onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}
            className="flex min-w-[320px] flex-1 items-center gap-4 rounded-xl border-[1.5px] border-dashed border-border-strong bg-bg-2/60 px-5 py-4 text-left transition-colors hover:border-primary/60">
            <span className="grid h-11 w-11 place-items-center rounded-[13px] bg-brand-gradient text-white shadow-glow"><Upload size={19} /></span>
            <span>
              <span className="block font-display text-[15px] font-bold">{file ? file.name : "Choose GSTR-2B file"}</span>
              <span className="block text-sm text-fg-subtle">JSON from the portal, or the Excel download (.xlsx)</span>
            </span>
          </button>
          <input ref={input} type="file" accept=".json,.xlsx" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <label className="w-48">
            <span className="label">Month (optional)</span>
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="field py-2.5" />
          </label>
          <button onClick={match} disabled={busy} className="btn h-[46px] px-6"><GitCompareArrows size={16} /> {busy ? "Matching…" : "Match invoices"}</button>
        </div>
        {err && <p className="relative mt-3 text-sm font-medium text-bad">{err}</p>}
        <p className="relative mt-3 text-xs text-fg-subtle">Try it with <code className="num text-fg-muted">test_invoices/sample_gstr2b_dec2026.json</code> after uploading the sample invoices.</p>
      </section>

      <AnimatePresence mode="wait">
        {run && s && (
          <motion.div key={run.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <p className="mt-8 text-sm text-fg-muted">
              <span className="font-semibold text-fg">{run.filename}</span> · period {run.period} · {s.twob_count} invoices in 2B, {s.books_count} in Bahi
            </p>

            <section className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <SummaryCard icon={CheckCircle2} tone="text-ok" glow="bg-ok/15" label="Matched" value={s.matched} sub={`ITC ${rupees(s.itc_matched, 0)}`} onClick={() => setFilter("matched")} />
              <SummaryCard icon={AlertTriangle} tone="text-warn" glow="bg-warn/15" label="Mismatch" value={s.mismatch} sub="amounts differ" onClick={() => setFilter("mismatch")} />
              <SummaryCard icon={AlertTriangle} tone="text-bad" glow="bg-bad/15" label="Missing in 2B" value={s.missing_in_2b} sub={`ITC at risk ${rupees(s.itc_at_risk, 0)}`} onClick={() => setFilter("missing_in_2b")} />
              <SummaryCard icon={FileQuestion} tone="text-info" glow="bg-info/15" label="Missing in books" value={s.missing_in_books} sub="not uploaded to Bahi" onClick={() => setFilter("missing_in_books")} />
            </section>

            <div className="mt-8 flex flex-wrap items-center gap-1 border-b border-border">
              {(["all", "mismatch", "missing_in_2b", "missing_in_books", "matched"] as const).map((k) => (
                <button key={k} onClick={() => setFilter(k)}
                  className={clsx("relative px-3 pb-2.5 pt-1 text-sm transition-colors", filter === k ? "text-fg" : "text-fg-subtle hover:text-fg-muted")}>
                  {k === "all" ? "All" : STATUS[k].label}
                  <span className="num ml-1.5 text-xs text-fg-subtle">{k === "all" ? run.rows.length : s[k]}</span>
                  {filter === k && <motion.span layoutId="recon-tab" className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-brand-gradient" />}
                </button>
              ))}
            </div>

            <div className="mt-4 overflow-hidden rounded-xl border border-border bg-surface/60">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-bg-2/60 text-left text-[11px] uppercase tracking-[0.1em] text-fg-subtle">
                    <th className="py-3 pl-5 font-semibold">Status</th>
                    <th className="py-3 font-semibold">Supplier</th>
                    <th className="py-3 font-semibold">Invoice no</th>
                    <th className="py-3 font-semibold">Date</th>
                    <th className="py-3 pr-4 text-right font-semibold">Books</th>
                    <th className="py-3 pr-4 text-right font-semibold">GSTR-2B</th>
                    <th className="py-3 pr-5 font-semibold">What to do</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <motion.tr key={`${r.status}-${r.invoice_id}-${r.invoice_number_2b}-${i}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.02 }}
                      className="border-t border-border/70 align-top first:border-0 hover:bg-surface-2/60">
                      <td className="py-3.5 pl-5">
                        <span className={clsx("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", STATUS[r.status].cls)}>
                          <span className={clsx("h-1.5 w-1.5 rounded-full", STATUS[r.status].dot)} />{STATUS[r.status].label}
                        </span>
                      </td>
                      <td className="max-w-[220px] py-3.5">
                        <p className="truncate font-semibold">{r.vendor ?? "—"}</p>
                        <p className="num truncate text-xs text-fg-subtle">{r.gstin}</p>
                      </td>
                      <td className="num py-3.5 text-[13px] text-fg-muted">
                        {r.invoice_id ? <Link href={`/app/invoices/${r.invoice_id}`} className="text-primary hover:underline">{r.invoice_number_books}</Link> : r.invoice_number_2b}
                        {r.invoice_number_books && r.invoice_number_2b && r.invoice_number_books !== r.invoice_number_2b && (
                          <p className="text-[11px] text-fg-subtle">2B: {r.invoice_number_2b}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap py-3.5 text-fg-muted">{shortDate(r.date)}</td>
                      <td className="num py-3.5 pr-4 text-right">{r.books ? rupees(r.books.total) : "—"}</td>
                      <td className="num py-3.5 pr-4 text-right">{r.twob ? rupees(r.twob.total) : "—"}</td>
                      <td className="max-w-[300px] py-3.5 pr-5 text-[13px]">
                        {r.diffs.length ? (
                          <ul className="space-y-0.5 text-warn">{r.diffs.map((d) => <li key={d}>{d}</li>)}</ul>
                        ) : (
                          <span className={r.status === "matched" ? "text-fg-subtle" : r.status === "missing_in_2b" ? "text-bad" : "text-info"}>
                            {r.note ?? "All amounts agree"}
                          </span>
                        )}
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {!run && !busy && (
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card mt-8 flex flex-col items-center p-10 text-center">
          <IllustrationSlot name="emptyRecon" className="w-[230px]" />
          <p className="mt-5 font-display text-2xl font-bold">No reconciliation yet</p>
          <p className="mt-1 max-w-md text-sm text-fg-muted">Upload this month&apos;s GSTR-2B above. Bahi matches every supplier invoice against your books and shows what needs attention.</p>
        </motion.div>
      )}

      {runs.length > 1 && (
        <section className="mt-10">
          <p className="label">Earlier reconciliations</p>
          <div className="flex flex-wrap gap-2">
            {runs.map((r) => (
              <button key={r.id} onClick={() => api.reconRun(r.id).then(setRun)}
                className={clsx("rounded-xl border px-4 py-2 text-left text-sm transition-colors",
                  run?.id === r.id ? "border-primary/50 bg-primary-soft" : "border-border bg-surface/60 hover:border-border-strong")}>
                <span className="font-semibold">{r.period}</span> <span className="text-fg-subtle">· {r.filename}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </PageShell>
  );
}

function SummaryCard({ icon: Icon, tone, glow, label, value, sub, onClick }: {
  icon: typeof CheckCircle2; tone: string; glow: string; label: string; value: number; sub: string; onClick: () => void;
}) {
  return (
    <button onClick={onClick} className="card relative overflow-hidden p-5 text-left transition-transform hover:-translate-y-0.5">
      <div className={clsx("pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-2xl", glow)} />
      <p className="label flex items-center gap-1.5"><Icon size={13} className={tone} /> {label}</p>
      <p className={clsx("mt-2 font-display text-4xl font-extrabold tracking-tight", tone)}>{value}</p>
      <p className="mt-1 text-xs text-fg-subtle">{sub}</p>
    </button>
  );
}
