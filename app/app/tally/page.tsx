"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Download, Save, Send, XCircle } from "lucide-react";
import { PageHeader, PageShell } from "@/components/app/PageHeader";
import { api, rupees, shortDate, TallyPreview, TallyPushResult, TallySettings } from "@/lib/api";

const FIELDS: [keyof TallySettings, string, string][] = [
  ["company_name", "Company name in Tally", "Leave empty to use the open company"],
  ["purchase_ledger", "Purchase ledger", ""],
  ["cgst_ledger", "Input CGST ledger", ""],
  ["sgst_ledger", "Input SGST ledger", ""],
  ["igst_ledger", "Input IGST ledger", ""],
  ["round_off_ledger", "Round off ledger", ""],
  ["party_group", "Group for supplier ledgers", ""],
  ["tally_url", "Tally address", "TallyPrime XML server, usually http://localhost:9000"],
];

export default function TallyPage() {
  const [settings, setSettings] = useState<TallySettings | null>(null);
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState<TallyPreview | null>(null);
  const [includeExported, setIncludeExported] = useState(false);
  const [markExported, setMarkExported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string; detail?: TallyPushResult } | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const loadPreview = useCallback(() => { api.tallyPreview(includeExported).then(setPreview).catch(() => {}); }, [includeExported]);
  useEffect(() => { api.tallySettings().then(setSettings).catch(() => {}); }, []);
  useEffect(() => { loadPreview(); }, [loadPreview]);

  async function saveSettings() {
    if (!settings) return;
    setSettings(await api.saveTallySettings(settings));
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
    loadPreview();
  }

  async function push() {
    setBusy(true);
    setResult(null);
    try {
      const r = await api.tallyPush(includeExported);
      setResult({
        ok: r.marked_exported,
        text: r.marked_exported
          ? `Tally created ${r.created} and altered ${r.altered} entries from ${r.sent} invoices.`
          : `Tally reported ${r.errors} error(s). Nothing was marked as exported.`,
        detail: r,
      });
      loadPreview();
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function download() {
    window.location.href = api.tallyXmlUrl(includeExported, markExported);
    if (markExported) setTimeout(loadPreview, 1200);
  }

  const count = preview?.count ?? 0;

  return (
    <PageShell>
      <PageHeader
        title="Tally export"
        subtitle="Approved invoices become Purchase vouchers in TallyPrime: purchase, input GST and round-off on the debit side, the supplier on the credit side with a bill reference. No retyping."
      />

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <section className="space-y-6">
          <div className="card relative overflow-hidden p-6">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary-glow/20 blur-3xl" />
            <p className="label">Ready for Tally</p>
            <p className="relative font-display text-5xl font-extrabold tracking-tight">{count}</p>
            <p className="relative mt-1 text-sm text-fg-muted">approved invoice{count === 1 ? "" : "s"} {includeExported ? "(including already exported)" : "not exported yet"}</p>
            <div className="relative mt-5 flex flex-wrap gap-2">
              <button onClick={download} disabled={!count} className="btn"><Download size={15} /> Download Tally XML</button>
              <button onClick={push} disabled={!count || busy} className="btn-ghost"><Send size={15} /> {busy ? "Sending…" : "Send to Tally directly"}</button>
            </div>
            <div className="relative mt-4 flex flex-wrap gap-5 text-sm text-fg-muted">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={markExported} onChange={(e) => setMarkExported(e.target.checked)} className="accent-primary" />
                Mark downloaded invoices as exported
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={includeExported} onChange={(e) => setIncludeExported(e.target.checked)} className="accent-primary" />
                Include already exported
              </label>
            </div>
            <AnimatePresence>
              {result && (
                <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className={clsx("relative mt-4 flex gap-2 rounded-lg border p-3 text-sm",
                    result.ok ? "border-ok/30 bg-ok-bg text-ok" : "border-bad/30 bg-bad-bg text-bad")}>
                  {result.ok ? <CheckCircle2 size={17} className="shrink-0" /> : <XCircle size={17} className="shrink-0" />}
                  <div>
                    <p>{result.text}</p>
                    {result.detail?.line_errors?.map((l) => <p key={l} className="num mt-1 text-xs">{l}</p>)}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div>
            <p className="label">Voucher preview</p>
            {preview && preview.invoices.length === 0 && (
              <p className="card p-6 text-sm text-fg-muted">Nothing to export. Approve invoices in the inbox first.</p>
            )}
            <div className="space-y-2">
              {preview?.invoices.map((inv) => (
                <div key={inv.id} className="card overflow-hidden">
                  <button onClick={() => setOpen(open === inv.id ? null : inv.id)} className="flex w-full items-center gap-4 px-5 py-3.5 text-left">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{inv.party_ledger}</p>
                      <p className="num text-xs text-fg-subtle">{inv.invoice_number} · {shortDate(inv.invoice_date)}{inv.exported_at ? " · exported" : ""}</p>
                    </div>
                    <span className="num">{rupees(inv.total)}</span>
                    <motion.span animate={{ rotate: open === inv.id ? 180 : 0 }}><ChevronDown size={16} className="text-fg-subtle" /></motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {open === inv.id && (
                      <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                        <table className="w-full border-t border-border text-sm">
                          <tbody>
                            {inv.lines.map((l, i) => (
                              <tr key={i} className="border-t border-border/60 first:border-0">
                                <td className="w-12 py-2 pl-5 text-xs font-bold text-fg-subtle">{l.side}</td>
                                <td className="py-2">{l.ledger}</td>
                                <td className={clsx("num py-2 pr-5 text-right", l.side === "Cr" ? "text-ok" : "text-fg")}>{rupees(l.amount)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="space-y-6">
          <div className="card p-6">
            <p className="font-display text-lg font-bold">Ledger names</p>
            <p className="mt-1 text-sm text-fg-muted">Use the exact names from your Tally company. Supplier ledgers are created under the group below if they don&apos;t exist.</p>
            <div className="mt-5 space-y-3">
              {settings && FIELDS.map(([key, label, hint]) => (
                <label key={key} className="block">
                  <span className="label">{label}</span>
                  <input value={String(settings[key] ?? "")} placeholder={hint}
                    onChange={(e) => setSettings({ ...settings, [key]: e.target.value })} className="field py-2" />
                </label>
              ))}
              {settings && (
                <label className="flex cursor-pointer items-center gap-2 pt-1 text-sm text-fg-muted">
                  <input type="checkbox" checked={settings.create_party_ledgers} className="accent-primary"
                    onChange={(e) => setSettings({ ...settings, create_party_ledgers: e.target.checked })} />
                  Create supplier ledgers in Tally automatically
                </label>
              )}
            </div>
            <button onClick={saveSettings} className="btn mt-5 w-full">
              {saved ? <><CheckCircle2 size={15} /> Saved</> : <><Save size={15} /> Save settings</>}
            </button>
          </div>

          <div className="card p-6 text-sm text-fg-muted">
            <p className="font-display text-lg font-bold text-fg">How to import</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5">
              <li><span className="text-fg">XML file:</span> in TallyPrime, open your company → Import → Transactions (or Masters &amp; Vouchers) → choose the downloaded file.</li>
              <li><span className="text-fg">Direct:</span> in TallyPrime, F1 Help → Settings → Connectivity → set &quot;TallyPrime acts as&quot; to Both, port 9000. Keep the company open, then press Send to Tally. This works when Bahi runs on the same network as Tally (e.g. <code className="num">npm run dev</code> on your PC); from Vercel, use the XML download.</li>
              <li>Each supplier&apos;s Tally ledger name can be set on the Vendors page.</li>
            </ol>
          </div>
        </section>
      </div>
    </PageShell>
  );
}
