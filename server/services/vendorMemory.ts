/**
 * Vendor memory: Bahi learns from every human correction.
 *  1. recordCorrections()  remember "for vendor X, field F was read as A but is really B".
 *  2. hintsForText()       give those corrections to the AI before it reads that vendor's next invoice.
 *  3. applyLearnedFixes()  auto-fix values we've seen corrected before; standardise the vendor name.
 *  4. vendorInsights()     compare with the vendor's history: unusual GST rate, unusually large amount.
 */
import type { Queryable } from "../db";

export const TRACKED_FIELDS = ["vendor_name", "vendor_gstin", "buyer_name", "buyer_gstin", "invoice_number", "invoice_date",
  "subtotal", "cgst", "sgst", "igst", "total"] as const;
const AUTO_FIX_FIELDS = ["vendor_name", "buyer_name", "buyer_gstin"];
const GSTIN_IN_TEXT = /\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;

const s = (v: unknown): string | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v.toFixed(2);
  return String(v);
};

export function snapshot(inv: Record<string, any>): Record<string, string | null> {
  return Object.fromEntries(TRACKED_FIELDS.map((f) => [f, s(inv[f])]));
}

export async function recordCorrections(q: Queryable, inv: Record<string, any>, before: Record<string, string | null>) {
  const after = snapshot(inv);
  const gstin = inv.vendor_gstin || before.vendor_gstin;
  let count = 0;
  for (const f of TRACKED_FIELDS) {
    if (before[f] !== after[f]) {
      await q.query("INSERT INTO corrections (vendor_gstin, field, wrong_value, right_value, invoice_id) VALUES ($1,$2,$3,$4,$5)",
        [gstin, f, before[f], after[f], inv.id]);
      count++;
    }
  }
  if (before.vendor_name !== after.vendor_name && gstin && inv.vendor_name) {
    await q.query("UPDATE vendors SET name = $1 WHERE gstin = $2", [inv.vendor_name, gstin]); // the human's spelling wins
  }
  return count;
}

export async function hintsForText(q: Queryable, text: string): Promise<string | null> {
  const gstins = [...new Set(text.match(GSTIN_IN_TEXT) ?? [])];
  if (!gstins.length) return null;
  const vendors = await q.query("SELECT gstin, name FROM vendors WHERE gstin = ANY($1)", [gstins]);
  const rows = await q.query("SELECT * FROM corrections WHERE vendor_gstin = ANY($1) ORDER BY id DESC LIMIT 8", [gstins]);
  const lines = [
    ...vendors.map((v) => `- Vendor ${v.gstin} is usually named "${v.name}".`),
    ...rows.map((c) => `- On a past invoice from ${c.vendor_gstin}, ${c.field} was read as "${c.wrong_value}" but the correct value was "${c.right_value}".`),
  ];
  return lines.length ? lines.join("\n") : null;
}

/** Mutates `inv` (a plain object) and returns notes describing what was changed. */
export async function applyLearnedFixes(q: Queryable, inv: Record<string, any>): Promise<string[]> {
  const notes: string[] = [];
  if (!inv.vendor_gstin) return notes;
  const [vendor] = await q.query("SELECT name FROM vendors WHERE gstin = $1", [inv.vendor_gstin]);
  if (vendor && inv.vendor_name && inv.vendor_name.trim().toLowerCase() !== vendor.name.trim().toLowerCase()) {
    notes.push(`Vendor name standardised to "${vendor.name}" (was read as "${inv.vendor_name}").`);
    inv.vendor_name = vendor.name;
  }
  const fixes = await q.query("SELECT * FROM corrections WHERE vendor_gstin = $1 AND field = ANY($2) ORDER BY id DESC",
    [inv.vendor_gstin, AUTO_FIX_FIELDS]);
  const done = new Set<string>();
  for (const c of fixes) {
    if (done.has(c.field) || !c.wrong_value || !c.right_value) continue;
    if (s(inv[c.field]) === c.wrong_value) {
      inv[c.field] = c.right_value;
      notes.push(`Learned fix applied: ${c.field.replace(/_/g, " ")} "${c.wrong_value}" → "${c.right_value}".`);
      done.add(c.field);
    }
  }
  return notes;
}

export const gstRate = (i: { subtotal: number | null; cgst: number; sgst: number; igst: number }) =>
  i.subtotal ? (Number(i.cgst) + Number(i.sgst) + Number(i.igst)) / Number(i.subtotal) : null;

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

export async function vendorInsights(q: Queryable, inv: Record<string, any>): Promise<string[]> {
  if (!inv.vendor_gstin) return [];
  const past = await q.query("SELECT subtotal, cgst, sgst, igst, total FROM invoices WHERE vendor_gstin = $1 AND status = 'approved' AND id <> $2 AND subtotal > 0",
    [inv.vendor_gstin, inv.id]);
  const issues: string[] = [];
  const name = inv.vendor_name || inv.vendor_gstin;
  const rate = gstRate(inv as any);
  if (past.length >= 2 && rate !== null) {
    const usual = median(past.map((p) => gstRate(p as any) ?? 0));
    if (Math.abs(rate - usual) > 0.02) issues.push(`${name} usually charges about ${Math.round(usual * 100)}% GST; this invoice is ${Math.round(rate * 100)}%`);
  }
  if (past.length >= 3 && inv.total) {
    const biggest = Math.max(...past.map((p) => Number(p.total) || 0));
    if (biggest > 0 && inv.total > 3 * biggest) {
      issues.push(`Unusually large: ₹${Number(inv.total).toLocaleString("en-IN", { minimumFractionDigits: 2 })} is more than 3× this vendor's largest previous invoice (₹${biggest.toLocaleString("en-IN", { minimumFractionDigits: 2 })})`);
    }
  }
  return issues;
}

export async function vendorProfile(q: Queryable, v: Record<string, any>) {
  const invoices = await q.query("SELECT status, subtotal, cgst, sgst, igst, total, invoice_date FROM invoices WHERE vendor_gstin = $1", [v.gstin]);
  const approved = invoices.filter((i) => i.status === "approved");
  const rates = approved.map((i) => gstRate(i as any)).filter((r): r is number => r !== null);
  const corrections = await q.query("SELECT * FROM corrections WHERE vendor_gstin = $1 ORDER BY id DESC", [v.gstin]);
  const fieldCounts: Record<string, number> = {};
  corrections.forEach((c) => { fieldCounts[c.field] = (fieldCounts[c.field] ?? 0) + 1; });
  const dates = invoices.map((i) => i.invoice_date).filter(Boolean).sort();
  return {
    id: v.id, gstin: v.gstin, name: v.name, tally_ledger: v.tally_ledger,
    invoice_count: invoices.length, approved_count: approved.length,
    total_spend: Math.round(approved.reduce((a, i) => a + (Number(i.total) || 0), 0) * 100) / 100,
    usual_gst_rate: rates.length ? Math.round(median(rates) * 10000) / 10000 : null,
    last_invoice_date: dates.length ? dates[dates.length - 1] : null,
    corrections_count: corrections.length,
    corrected_fields: fieldCounts,
    recent_corrections: corrections.slice(0, 10).map((c) => ({ field: c.field, wrong: c.wrong_value, right: c.right_value, invoice_id: c.invoice_id, at: c.created_at })),
    last_seen: v.last_seen,
  };
}
