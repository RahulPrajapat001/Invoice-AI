"use client";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { ArrowRight, Brain, Check } from "lucide-react";
import { IllustrationSlot } from "@/components/illustrations/IllustrationSlot";
import { PageHeader, PageShell } from "@/components/app/PageHeader";
import { api, rupees, shortDate, VendorProfile } from "@/lib/api";

export default function VendorsPage() {
  const [vendors, setVendors] = useState<VendorProfile[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = () => api.vendors().then(setVendors).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  return (
    <PageShell>
      <PageHeader
        title="Vendors"
        subtitle="Bahi remembers every supplier: their usual GST rate, their spend, and every correction you made on their invoices. Corrections are applied automatically next time and given to the AI as hints."
      />
      {err && <p className="text-sm text-bad">Could not reach the backend: {err}</p>}
      {vendors === null && !err ? (
        <div className="grid gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-56 animate-pulse rounded-xl bg-surface-2/60" />)}</div>
      ) : vendors && vendors.length === 0 ? (
        <div className="card p-10 text-center">
          <IllustrationSlot name="emptyVendors" className="mx-auto w-[220px]" />
          <p className="mt-4 font-display text-2xl font-bold">No vendors yet</p>
          <p className="mt-1 text-sm text-fg-muted">Vendors appear here once one of their invoices is approved.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {vendors?.map((v, i) => <VendorCard key={v.id} v={v} delay={i * 0.05} onSaved={load} />)}
        </div>
      )}
    </PageShell>
  );
}

function VendorCard({ v, delay, onSaved }: { v: VendorProfile; delay: number; onSaved: () => void }) {
  const [ledger, setLedger] = useState(v.tally_ledger ?? "");
  const [saved, setSaved] = useState(false);
  const dirty = ledger !== (v.tally_ledger ?? "");

  async function save() {
    await api.updateVendor(v.id, { tally_ledger: ledger });
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    onSaved();
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay }} className="card relative overflow-hidden p-6">
      <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-primary-glow/10 blur-2xl" />
      <div className="relative flex items-start gap-4">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[13px] border border-primary/30 bg-primary-soft font-display text-sm font-extrabold text-primary">
          {v.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg font-bold">{v.name}</p>
          <p className="num text-xs text-fg-subtle">{v.gstin}</p>
        </div>
        {v.corrections_count > 0 && (
          <span className="pill !px-2.5 !py-1 !text-[11px]"><Brain size={12} /> {v.corrections_count} learned</span>
        )}
      </div>

      <dl className="relative mt-5 grid grid-cols-3 gap-3">
        <Stat label="Invoices" value={`${v.approved_count}/${v.invoice_count}`} hint="approved / all" />
        <Stat label="Spend" value={rupees(v.total_spend, 0)} />
        <Stat label="Usual GST" value={v.usual_gst_rate === null ? "—" : `${Math.round(v.usual_gst_rate * 100)}%`} />
      </dl>

      {v.recent_corrections.length > 0 && (
        <div className="relative mt-5 rounded-lg border border-border bg-bg-2/60 p-3">
          <p className="label !mb-2">What Bahi learned</p>
          <ul className="space-y-1.5 text-[13px]">
            {v.recent_corrections.slice(0, 4).map((c, i) => (
              <li key={i} className="flex flex-wrap items-center gap-1.5">
                <span className="text-fg-subtle">{c.field.replace(/_/g, " ")}:</span>
                <span className="text-bad line-through decoration-bad/60">{c.wrong ?? "empty"}</span>
                <ArrowRight size={12} className="text-fg-subtle" />
                <span className="text-ok">{c.right ?? "empty"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="relative mt-5 flex items-end gap-2">
        <label className="flex-1">
          <span className="label">Tally ledger name</span>
          <input value={ledger} onChange={(e) => setLedger(e.target.value)} placeholder={v.name} className="field py-2" />
        </label>
        <button onClick={save} disabled={!dirty && !saved} className="btn-ghost h-[38px]">
          {saved ? <><Check size={14} className="text-ok" /> Saved</> : "Save"}
        </button>
      </div>
      {v.last_invoice_date && <p className="relative mt-3 text-xs text-fg-subtle">Last invoice {shortDate(v.last_invoice_date)}</p>}
    </motion.div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border bg-bg-2/50 px-3 py-2.5" title={hint}>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.1em] text-fg-subtle">{label}</dt>
      <dd className="num mt-1 truncate text-[15px] font-semibold text-fg">{value}</dd>
    </div>
  );
}
