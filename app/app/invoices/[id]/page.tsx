"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Plus, RotateCw, Sparkles, Trash2, X } from "lucide-react";
import { Stamp } from "@/components/Stamp";
import { PdfCanvas, usePdfPages } from "@/components/app/PdfPages";
import { api, Box, Boxes, InvoiceDetail, rupees, shortDate } from "@/lib/api";

type Draft = {
  vendor_name: string; vendor_gstin: string; buyer_name: string; buyer_gstin: string;
  invoice_number: string; invoice_date: string;
  subtotal: string; cgst: string; sgst: string; igst: string; total: string;
  items: { description: string; hsn_code: string; qty: string; rate: string; amount: string }[];
};

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const n = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(/,/g, "")));

function toDraft(d: InvoiceDetail): Draft {
  return {
    vendor_name: s(d.vendor_name), vendor_gstin: s(d.vendor_gstin), buyer_name: s(d.buyer_name),
    buyer_gstin: s(d.buyer_gstin), invoice_number: s(d.invoice_number), invoice_date: s(d.invoice_date),
    subtotal: s(d.subtotal), cgst: s(d.cgst), sgst: s(d.sgst), igst: s(d.igst), total: s(d.total),
    items: d.items.map((i) => ({ description: i.description, hsn_code: s(i.hsn_code), qty: s(i.qty), rate: s(i.rate), amount: s(i.amount) })),
  };
}

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const invoiceId = Number(id);
  const router = useRouter();
  const [inv, setInv] = useState<InvoiceDetail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [queue, setQueue] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [popStamp, setPopStamp] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<Boxes | null>(null);
  const [activeField, setActiveField] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api.get(invoiceId);
      setInv(d);
      setDraft(toDraft(d));
      setErr(null);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [invoiceId]);

  useEffect(() => { load(); }, [load]);

  // Where each value sits on the page (for the highlight boxes); refreshed after every save
  const boxKey = inv ? `${inv.id}-${inv.status}-${inv.processed_at}-${inv.reviewed_at}` : "";
  useEffect(() => {
    if (!inv || !inv.invoice_date) { setBoxes(null); return; }
    api.boxes(inv.id).then(setBoxes).catch(() => setBoxes(null));
  }, [boxKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    api.list({ status: "needs_review" }).then((r) => setQueue(r.items.map((i) => i.id).reverse())).catch(() => {});
  }, [inv?.status]);

  // If it's waiting in the queue (e.g. after "Re-read"), process it now; then check back every second
  const processing = useRef(false);
  useEffect(() => {
    if (inv?.status !== "queued" || processing.current) return;
    processing.current = true;
    api.process(inv.id).catch(() => {}).finally(() => { processing.current = false; load(); });
  }, [inv?.status, inv?.id, load]);
  useEffect(() => {
    if (!inv || (inv.status !== "queued" && inv.status !== "processing")) return;
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [inv, load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const dirty = useMemo(() => inv && draft && JSON.stringify(toDraft(inv)) !== JSON.stringify(draft), [inv, draft]);
  const nextId = useMemo(() => queue.find((q) => q !== invoiceId), [queue, invoiceId]);

  const act = useCallback(async (fn: () => Promise<InvoiceDetail>, msg: string, pop = false) => {
    setSaving(true);
    try {
      const d = await fn();
      setInv(d);
      setDraft(toDraft(d));
      setPopStamp(pop);
      setToast(msg);
    } catch (e) {
      setToast((e as Error).message);
    } finally {
      setSaving(false);
    }
  }, []);

  const save = useCallback(() => {
    if (!draft) return;
    const body = {
      vendor_name: draft.vendor_name, vendor_gstin: draft.vendor_gstin || null, buyer_name: draft.buyer_name || null,
      buyer_gstin: draft.buyer_gstin || null, invoice_number: draft.invoice_number, invoice_date: draft.invoice_date || null,
      subtotal: n(draft.subtotal), cgst: n(draft.cgst), sgst: n(draft.sgst), igst: n(draft.igst), total: n(draft.total),
      items: draft.items.map((i) => ({ description: i.description, hsn_code: i.hsn_code || null, qty: n(i.qty), rate: n(i.rate), amount: n(i.amount) })),
    };
    act(() => api.update(invoiceId, body as Partial<InvoiceDetail>), "Saved. All checks ran again.", true);
  }, [draft, invoiceId, act]);

  const approve = useCallback(() => act(() => api.approve(invoiceId), "Approved and filed.", true), [act, invoiceId]);

  // Keyboard: A = approve, N = next to check, Ctrl/Cmd+S = save
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        if (dirty) save();
        return;
      }
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "a" && inv?.invoice_date && inv.status !== "approved" && !dirty) approve();
      if (e.key === "n" && nextId) router.push(`/app/invoices/${nextId}`);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [approve, save, dirty, inv, nextId, router]);

  if (err) {
    return (
      <div className="p-10">
        <Link href="/app" className="text-sm text-fg-muted hover:text-fg">← Inbox</Link>
        <p className="mt-6 text-bad">{err}</p>
      </div>
    );
  }
  if (!inv || !draft) return <div className="p-10"><div className="h-8 w-60 animate-pulse rounded bg-surface-2" /></div>;

  const reading = inv.status === "queued" || inv.status === "processing";
  const itemsSum = draft.items.reduce((a, i) => a + n(i.amount), 0);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value });
  const setItem = (idx: number, k: keyof Draft["items"][number], v: string) => {
    const items = draft.items.map((it, i) => (i === idx ? { ...it, [k]: v } : it));
    if (k === "qty" || k === "rate") items[idx].amount = String(+(n(items[idx].qty) * n(items[idx].rate)).toFixed(2));
    setDraft({ ...draft, items });
  };

  return (
    <div className="flex h-screen flex-col">
      {/* Top bar */}
      <header className="flex items-center gap-4 border-b border-border bg-bg-2/80 px-6 py-3 backdrop-blur-xl">
        <Link href="/app" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
          <ArrowLeft size={15} /> Inbox
        </Link>
        <span className="h-4 w-px bg-border" />
        <span className="truncate text-sm font-medium text-fg-subtle">{inv.original_filename}</span>
        <Stamp status={inv.status} pop={popStamp} size="lg" />
        <div className="ml-auto flex items-center gap-2">
          {inv.invoice_date && (
            <button onClick={() => act(() => api.reject(invoiceId), "Rejected.")} disabled={saving || inv.status === "rejected"} className="btn-ghost py-1.5">
              <X size={15} /> Reject
            </button>
          )}
          {dirty ? (
            <button onClick={save} disabled={saving} className="btn py-1.5">
              Save and re-check <kbd className="num rounded bg-white/15 px-1 text-[10px]">⌘S</kbd>
            </button>
          ) : inv.invoice_date && inv.status !== "approved" ? (
            <button onClick={approve} disabled={saving} className="btn !bg-none bg-ok py-1.5 text-white shadow-[0_10px_30px_-12px_rgb(var(--ok))] dark:text-bg">
              <Check size={15} /> Approve <kbd className="num rounded bg-black/15 px-1 text-[10px]">A</kbd>
            </button>
          ) : null}
          {nextId && (
            <Link href={`/app/invoices/${nextId}`} className="btn-ghost py-1.5">
              Next to check <kbd className="num rounded bg-surface-2 px-1 text-[10px]">N</kbd> <ArrowRight size={15} />
            </Link>
          )}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[1.05fr_1fr]">
        {/* Original document */}
        <OriginalPages id={invoiceId} boxes={boxes} active={activeField} problems={problemFields(inv, draft)}
          onPick={(field) => (document.querySelector(`[data-field="${field}"]`) as HTMLInputElement | null)?.focus()} />

        {/* Extracted data */}
        <div className="min-h-0 overflow-y-auto px-8 py-6"
          onFocusCapture={(e) => setActiveField((e.target as HTMLElement).dataset.field ?? null)}
          onBlurCapture={() => setActiveField(null)}>
          {reading ? (
            <ReadingState />
          ) : inv.status === "failed" ? (
            <div className="rounded-lg border border-bad/40 bg-bad-bg p-5">
              <p className="font-display text-2xl font-bold text-bad">Couldn&apos;t read this one.</p>
              <p className="mt-2 text-sm text-fg-muted">{inv.error}</p>
              <button onClick={() => act(() => api.reprocess(invoiceId), "Sent back to the reader.")} className="btn mt-4">
                <RotateCw size={15} /> Try again
              </button>
            </div>
          ) : (
            <>
              <AnimatePresence>
                {inv.issues.length > 0 && (
                  <motion.section initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                    className="mb-7 rounded-lg border border-bad/30 bg-bad-bg/60 p-4">
                    <p className="label !text-bad">{inv.status === "approved" ? "Approved despite" : "Needs a look"}</p>
                    <ul className="space-y-1.5">
                      {inv.issues.map((i) => (
                        <li key={i} className="flex gap-2 text-[14px] font-medium leading-snug text-bad"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-bad" />{i}</li>
                      ))}
                    </ul>
                    {inv.duplicate_of && (
                      <Link href={`/app/invoices/${inv.duplicate_of}`} className="mt-2 inline-block text-sm text-primary underline underline-offset-2">
                        Open invoice #{inv.duplicate_of}
                      </Link>
                    )}
                  </motion.section>
                )}
              </AnimatePresence>

              {inv.notes && inv.notes.length > 0 && (
                <section className="mb-7 rounded-lg border border-primary/30 bg-primary-soft/50 p-4">
                  <p className="label !text-primary flex items-center gap-1.5"><Sparkles size={12} /> Learned from past corrections</p>
                  <ul className="space-y-1">
                    {inv.notes.map((note) => (
                      <li key={note} className="text-[13px] leading-snug text-fg-muted">{note}</li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="grid grid-cols-2 gap-x-4 gap-y-3">
                <L label="Vendor" className="col-span-2"><input className="field" value={draft.vendor_name} onChange={set("vendor_name")} data-field="vendor_name" /></L>
                <L label="Vendor GSTIN"><input className="field num uppercase" value={draft.vendor_gstin} onChange={set("vendor_gstin")} data-field="vendor_gstin" /></L>
                <L label="Buyer GSTIN"><input className="field num uppercase" value={draft.buyer_gstin} onChange={set("buyer_gstin")} data-field="buyer_gstin" /></L>
                <L label="Invoice no"><input className="field num" value={draft.invoice_number} onChange={set("invoice_number")} data-field="invoice_number" /></L>
                <L label="Invoice date"><input type="date" className="field num" value={draft.invoice_date} onChange={set("invoice_date")} data-field="invoice_date" /></L>
              </section>

              <section className="mt-8">
                <div className="mb-2 flex items-baseline justify-between">
                  <p className="label">Line items</p>
                  <p className="text-xs text-fg-subtle">Items add up to <span className="num text-fg">{rupees(itemsSum)}</span></p>
                </div>
                <div className="overflow-hidden rounded-lg border border-border bg-surface/50">
                  <table className="w-full text-sm">
                    <thead className="bg-bg-2 text-left text-[10px] uppercase tracking-[0.1em] text-fg-subtle">
                      <tr>
                        <th className="px-2 py-2 font-medium">Description</th>
                        <th className="w-16 px-1 py-2 font-medium">HSN</th>
                        <th className="w-16 px-1 py-2 text-right font-medium">Qty</th>
                        <th className="w-24 px-1 py-2 text-right font-medium">Rate</th>
                        <th className="w-28 px-1 py-2 text-right font-medium">Amount</th>
                        <th className="w-7" />
                      </tr>
                    </thead>
                    <tbody>
                      {draft.items.map((it, idx) => {
                        const off = Math.abs(n(it.qty) * n(it.rate) - n(it.amount)) > 1;
                        return (
                          <tr key={idx} className="border-t border-border">
                            <td className="px-1 py-1"><input className="field border-transparent bg-transparent" value={it.description} onChange={(e) => setItem(idx, "description", e.target.value)} data-field={`item-${idx}-description`} /></td>
                            <td className="px-1 py-1"><input className="field num border-transparent bg-transparent px-1" value={it.hsn_code} onChange={(e) => setItem(idx, "hsn_code", e.target.value)} /></td>
                            <td className="px-1 py-1"><input className="field num border-transparent bg-transparent px-1 text-right" value={it.qty} onChange={(e) => setItem(idx, "qty", e.target.value)} data-field={`item-${idx}-amount`} /></td>
                            <td className="px-1 py-1"><input className="field num border-transparent bg-transparent px-1 text-right" value={it.rate} onChange={(e) => setItem(idx, "rate", e.target.value)} data-field={`item-${idx}-amount`} /></td>
                            <td className="px-1 py-1"><input className={clsx("field num border-transparent bg-transparent px-1 text-right", off && "!text-bad")} value={it.amount} onChange={(e) => setItem(idx, "amount", e.target.value)} data-field={`item-${idx}-amount`} /></td>
                            <td className="pr-1">
                              <button aria-label="Remove line" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== idx) })} className="grid h-7 w-6 place-items-center text-fg-subtle hover:text-bad">
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <button
                    onClick={() => setDraft({ ...draft, items: [...draft.items, { description: "", hsn_code: "", qty: "1", rate: "0", amount: "0" }] })}
                    className="flex w-full items-center gap-1.5 border-t border-border px-3 py-2 text-xs text-fg-muted hover:bg-surface-2"
                  >
                    <Plus size={13} /> Add line
                  </button>
                </div>
              </section>

              <section className="ml-auto mt-6 w-72 space-y-2">
                <Row label="Subtotal" field="subtotal" value={draft.subtotal} onChange={set("subtotal")} warn={Math.abs(itemsSum - n(draft.subtotal)) > 1} />
                <Row label="CGST" field="cgst" value={draft.cgst} onChange={set("cgst")} />
                <Row label="SGST" field="sgst" value={draft.sgst} onChange={set("sgst")} />
                <Row label="IGST" field="igst" value={draft.igst} onChange={set("igst")} />
                <div className="border-t border-border-strong pt-2">
                  <Row label="Total" field="total" value={draft.total} onChange={set("total")} bold
                    warn={Math.abs(n(draft.subtotal) + n(draft.cgst) + n(draft.sgst) + n(draft.igst) - n(draft.total)) > 1} />
                </div>
              </section>

              <footer className="mt-10 flex items-center justify-between border-t border-border pt-4 text-xs text-fg-subtle">
                <span>
                  Read by {inv.extraction_method === "demo" ? "demo rules" : inv.extraction_method === "vision" ? "vision model (scan)" : "AI from PDF text"}
                  {inv.processed_at ? ` · ${shortDate(inv.processed_at)}` : ""}
                  {inv.tally_exported_at ? " · Sent to Tally" : ""}
                </span>
                <span className="flex gap-3">
                  <button onClick={() => act(() => api.reprocess(invoiceId), "Sent back to the reader.")} className="hover:text-fg">Re-read</button>
                  <button onClick={async () => { await api.remove(invoiceId); router.push("/app"); }} className="hover:text-bad">Delete</button>
                </span>
              </footer>
            </>
          )}
        </div>
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}
            className="glass fixed bottom-6 left-1/2 -translate-x-1/2 rounded-xl px-5 py-3 text-sm font-semibold text-fg shadow-glow">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const FIELD_LABELS: Record<string, string> = {
  vendor_name: "Vendor", vendor_gstin: "Vendor GSTIN", buyer_name: "Buyer", buyer_gstin: "Buyer GSTIN",
  invoice_number: "Invoice no", invoice_date: "Invoice date", subtotal: "Subtotal", cgst: "CGST", sgst: "SGST",
  igst: "IGST", total: "Total",
};

/** Which fields to outline in red on the page, from the rules that tripped. */
function problemFields(inv: InvoiceDetail, draft: Draft): Set<string> {
  const out = new Set<string>();
  const text = inv.issues.join(" | ");
  if (/Vendor GSTIN/.test(text)) out.add("vendor_gstin");
  if (/Buyer GSTIN/.test(text)) out.add("buyer_gstin");
  if (/duplicate/i.test(text)) out.add("invoice_number");
  if (/Invoice date/.test(text)) out.add("invoice_date");
  if (/CGST|SGST|IGST|GST is|usually charges|states/.test(text)) {
    if (inv.cgst) out.add("cgst");
    if (inv.sgst) out.add("sgst");
    if (inv.igst) out.add("igst");
  }
  if (/subtotal|Subtotal/.test(text)) out.add("subtotal");
  if (/but total is|Unusually large/.test(text)) out.add("total");
  draft.items.forEach((it, i) => {
    if (Math.abs(n(it.qty) * n(it.rate) - n(it.amount)) > 1) out.add(`item-${i}-amount`);
  });
  return out;
}

function OriginalPages({ id, boxes, active, problems, onPick }: {
  id: number; boxes: Boxes | null; active: string | null; problems: Set<string>; onPick: (field: string) => void;
}) {
  const { pages, error: pdfError, doc } = usePdfPages(api.fileUrl(id));

  // Flatten header fields + item boxes into one list: [fieldKey, label, box]
  const all: [string, string, Box][] = [];
  if (boxes?.available) {
    Object.entries(boxes.fields).forEach(([k, b]) => all.push([k, FIELD_LABELS[k] ?? k, b]));
    boxes.items.forEach((it) => {
      if (it.amount) all.push([`item-${it.index}-amount`, `Line ${it.index + 1} amount`, it.amount]);
      if (it.description) all.push([`item-${it.index}-description`, `Line ${it.index + 1}`, it.description]);
    });
  }

  // Scroll the active box into view
  useEffect(() => {
    if (!active) return;
    document.querySelector(`[data-box="${active}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  return (
    <div className="min-h-0 overflow-y-auto border-r border-border p-6" style={{ background: "radial-gradient(ellipse at top, rgb(var(--primary-soft)) 0%, rgb(var(--bg-2)) 70%)" }}>
      <div className="mx-auto max-w-[680px] space-y-4">
        {pdfError && <p className="rounded-lg border border-bad/30 bg-bad-bg p-4 text-sm text-bad">{pdfError}</p>}
        {!pages.length && !pdfError && <div className="aspect-[1/1.414] w-full animate-pulse rounded-md bg-surface-2" />}
        {pages.map((size, i) => (
          <motion.div key={i} className="relative" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
            style={{ aspectRatio: `${size.width} / ${size.height}` }}>
            <PdfCanvas doc={doc} pageNumber={i + 1}
              className="h-full w-full rounded-md bg-white shadow-[0_30px_80px_-30px_rgba(0,0,0,0.8)] ring-1 ring-border" />
            {all.filter(([, , b]) => b.page === i + 1).map(([key, label, b]) => {
              const isActive = active === key;
              const isProblem = problems.has(key);
              if (!isActive && !isProblem) return (
                <button key={key} data-box={key} aria-label={`Edit ${label}`} onClick={() => onPick(key)}
                  className="absolute rounded-[3px] transition-colors hover:bg-primary/15 hover:ring-1 hover:ring-primary/60"
                  style={{ left: `${b.x * 100 - 0.6}%`, top: `${b.y * 100 - 0.5}%`, width: `${b.w * 100 + 1.2}%`, height: `${b.h * 100 + 1}%` }} />
              );
              return (
                <motion.button key={key} data-box={key} onClick={() => onPick(key)}
                  initial={{ opacity: 0, scale: 1.15 }} animate={{ opacity: 1, scale: 1 }}
                  className={clsx("absolute rounded-[3px] ring-2",
                    isActive ? "z-10 bg-primary/20 ring-primary shadow-[0_0_0_4px_rgb(var(--primary)/0.25),0_0_24px_rgb(var(--primary)/0.6)]"
                             : "bg-bad/10 ring-bad/80 [box-shadow:0_0_14px_rgba(248,113,113,0.35)]")}
                  style={{ left: `${b.x * 100 - 0.6}%`, top: `${b.y * 100 - 0.5}%`, width: `${b.w * 100 + 1.2}%`, height: `${b.h * 100 + 1}%` }}>
                  {isActive && (
                    <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-primary px-1.5 py-0.5 text-[10px] font-bold text-white shadow-glow">
                      {label}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </motion.div>
        ))}
        <p className="text-center text-xs text-fg-subtle">
          {boxes?.available
            ? "Click a field on the right (or a value on the page) to see where it was read. Red = a check failed."
            : boxes?.reason ?? ""}
        </p>
        <a href={api.fileUrl(id)} target="_blank" rel="noreferrer" className="block text-center text-xs text-fg-subtle hover:text-fg">
          Open the original PDF
        </a>
      </div>
    </div>
  );
}

function L({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={className}><span className="label">{label}</span>{children}</label>;
}

function Row({ label, field, value, onChange, bold, warn }: {
  label: string; field: string; value: string; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; bold?: boolean; warn?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className={clsx("text-sm", bold ? "font-semibold" : "text-fg-muted")}>{label}</span>
      <span className="relative w-36">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-fg-subtle">₹</span>
        <input value={value} onChange={onChange} data-field={field}
          className={clsx("field num pl-6 text-right", bold && "font-semibold", warn && "!border-bad !text-bad")} />
      </span>
    </label>
  );
}

function ReadingState() {
  return (
    <div className="space-y-4 pt-2">
      <p className="font-display text-2xl font-bold text-fg-muted">Reading the invoice…</p>
      {[70, 45, 90, 60, 80].map((w, i) => (
        <motion.div key={i} className="h-8 rounded bg-surface-2" style={{ width: `${w}%` }}
          animate={{ opacity: [0.5, 1, 0.5] }} transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.12 }} />
      ))}
    </div>
  );
}
