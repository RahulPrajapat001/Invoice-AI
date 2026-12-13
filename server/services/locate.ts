/**
 * Where does each extracted value sit on the PDF page? (highlight boxes on the review screen)
 * We search the page's words for the value in the formats invoices usually print it, and return
 * the box as fractions (0..1) of the page size so the browser can draw it at any zoom.
 * Scanned PDFs have no word positions, so boxes aren't available for them.
 */
import { indianFormat, western } from "./format";
import { normWord, readPdf, type Word } from "./pdf";

const LINE_TOL = 3;
const LABELS: Record<string, Set<string>> = {
  subtotal: new Set(["subtotal", "sub-total", "taxable", "sub"]),
  cgst: new Set(["cgst"]),
  sgst: new Set(["sgst", "utgst"]),
  igst: new Set(["igst"]),
  total: new Set(["total", "grand", "payable", "amount"]),
};

export interface Box { page: number; x: number; y: number; w: number; h: number }

function box(ws: Word[]): Box {
  const x0 = Math.min(...ws.map((w) => w.x0)), x1 = Math.max(...ws.map((w) => w.x1));
  const top = Math.min(...ws.map((w) => w.top)), bottom = Math.max(...ws.map((w) => w.bottom));
  const p = ws[0];
  return { page: p.page, x: x0 / p.pw, y: top / p.ph, w: (x1 - x0) / p.pw, h: (bottom - top) / p.ph };
}

const sameLine = (words: Word[], w: Word) => words.filter((o) => o.page === w.page && Math.abs(o.top - w.top) <= LINE_TOL);

export function moneyVariants(v: number): Set<string> {
  const out = new Set([western(v), v.toFixed(2), indianFormat(v)]);
  if (Number.isInteger(v)) [western(v, 0), String(v), indianFormat(v, 0)].forEach((x) => out.add(x));
  return out;
}

function dateVariants(iso: string): Set<string> {
  const [y, m, d] = iso.split("-");
  const mon = new Date(iso + "T00:00:00Z").toLocaleString("en-US", { month: "short", timeZone: "UTC" }).toLowerCase();
  return new Set([`${d}-${m}-${y}`, `${d}/${m}/${y}`, `${d}.${m}.${y}`, iso, `${d}-${mon}-${y}`, `${d}-${m}-${y.slice(2)}`, `${d}/${m}/${y.slice(2)}`]);
}

export function findSequence(words: Word[], value: string): Word[] | null {
  const tokens = value.split(/\s+/).map(normWord).filter(Boolean);
  if (!tokens.length) return null;
  for (let i = 0; i <= words.length - tokens.length; i++) {
    const chunk = words.slice(i, i + tokens.length);
    if (chunk.every((c, j) => c.norm === tokens[j]) && new Set(chunk.map((c) => c.page)).size === 1) return chunk;
  }
  if (tokens.length === 1 && tokens[0].length >= 6) {
    const glued = words.find((w) => w.norm.endsWith(tokens[0])); // "No:INV-1" / "GSTIN:29ABC..."
    if (glued) return [glued];
  }
  return null;
}

export function findMoney(words: Word[], value: number, field?: string, near?: Word[] | null): Word[] | null {
  const variants = moneyVariants(value);
  const hits = words.filter((w) => variants.has(w.norm));
  if (!hits.length) return null;
  if (near) {
    const a = near[0];
    const same = hits.filter((h) => h.page === a.page && Math.abs(h.top - a.top) <= LINE_TOL);
    return same.length ? [same[same.length - 1]] : null;
  }
  if (field && LABELS[field]) {
    let labelled = hits.filter((h) => sameLine(words, h).some((o) => LABELS[field].has(o.norm)));
    if (field === "total") {
      const noSub = labelled.filter((h) => !sameLine(words, h).some((o) => o.norm.startsWith("sub")));
      if (noSub.length) labelled = noSub;
    }
    if (labelled.length) return [labelled[labelled.length - 1]];
  }
  return [hits[hits.length - 1]];
}

export interface InvoiceLike {
  extraction_method: string | null;
  vendor_name: string | null; buyer_name: string | null; vendor_gstin: string | null; buyer_gstin: string | null;
  invoice_number: string | null; invoice_date: string | null;
  subtotal: number | null; cgst: number; sgst: number; igst: number; total: number | null;
  items: { description: string; amount: number }[];
}

export async function locateFields(inv: InvoiceLike, pdf: Uint8Array) {
  if (inv.extraction_method === "vision") return { available: false, reason: "Scanned invoice: word positions are not available.", fields: {}, items: [] };
  let words: Word[];
  try {
    words = (await readPdf(pdf)).words;
  } catch (e: any) {
    return { available: false, reason: `Could not read the PDF: ${e?.message ?? e}`, fields: {}, items: [] };
  }
  if (!words.length) return { available: false, reason: "No text layer in this PDF.", fields: {}, items: [] };

  const fields: Record<string, Box> = {};
  const put = (name: string, found: Word[] | null) => { if (found) fields[name] = box(found); };
  for (const name of ["vendor_name", "buyer_name", "vendor_gstin", "buyer_gstin", "invoice_number"] as const) {
    const v = inv[name];
    if (v) put(name, findSequence(words, String(v)));
  }
  if (inv.invoice_date) {
    const dv = dateVariants(inv.invoice_date);
    const hit = words.find((w) => dv.has(w.norm));
    put("invoice_date", hit ? [hit] : null);
  }
  for (const name of ["subtotal", "cgst", "sgst", "igst", "total"] as const) {
    const v = inv[name];
    if (v) put(name, findMoney(words, Number(v), name));
  }
  const items = inv.items.map((it, index) => {
    const desc = findSequence(words, it.description);
    const amount = desc ? findMoney(words, it.amount, undefined, desc) : null;
    return { index, ...(desc ? { description: box(desc) } : {}), ...(amount ? { amount: box(amount) } : {}) };
  });
  return { available: true, reason: null, fields, items };
}
