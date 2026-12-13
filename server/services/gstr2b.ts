/**
 * GSTR-2B reconciliation.
 * GSTR-2B (GST portal, monthly) lists the purchase invoices your suppliers have filed. Input tax
 * credit (ITC) can only be claimed for invoices in it. Upload it here; we match it with Bahi's invoices.
 *   matched | mismatch (amounts differ) | missing_in_2b (ITC at risk) | missing_in_books (not uploaded)
 * Key: supplier GSTIN + invoice number, compared after normalising ("INV/0458" == "inv-0458"), with a fuzzy fallback.
 */
import ExcelJS from "exceljs";
import { getDb } from "../db";
import { indianFormat } from "./format";
import * as gst from "./gstin";

const TOL = 1.0;

export interface TwoB {
  gstin: string; trade_name: string | null; invoice_number: string; invoice_date: string | null;
  taxable: number; igst: number; cgst: number; sgst: number; total: number;
}
export class TwoBError extends Error {}

export const normNumber = (s: string | null | undefined) =>
  (s ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase().replace(/(?<=[A-Z])0+(?=\d)/g, "");

const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : typeof v === "number" ? v : parseFloat(String(v).replace(/[^0-9.\-]/g, "")) || 0);

export function parseDate(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  return isNaN(+d) ? null : d.toISOString().slice(0, 10);
}

export function parseJson(buf: Uint8Array): { records: TwoB[]; period: string | null } {
  let doc: any;
  try {
    doc = JSON.parse(Buffer.from(buf).toString("utf8").replace(/^﻿/, ""));
  } catch (e: any) {
    throw new TwoBError(`Not a valid JSON file: ${e.message}`);
  }
  const root = doc?.data ?? doc;
  const docdata = root?.docdata ?? root;
  const b2b = docdata?.b2b;
  if (!Array.isArray(b2b)) throw new TwoBError("This JSON has no B2B section (data.docdata.b2b). Is it a GSTR-2B file?");
  const rtn = String(root?.rtnprd ?? doc?.rtnprd ?? "");
  const period = /^\d{6}$/.test(rtn) ? `${rtn.slice(2)}-${rtn.slice(0, 2)}` : null;
  const records: TwoB[] = [];
  for (const sup of b2b) {
    const ctin = gst.normalize(sup.ctin) ?? "";
    for (const inv of sup.inv ?? []) {
      const items = inv.items ?? [];
      const sum = (k: string) => (k in inv ? num(inv[k]) : items.reduce((a: number, it: any) => a + num(it[k]), 0));
      const taxable = sum("txval"), igst = sum("igst"), cgst = sum("cgst"), sgst = sum("sgst");
      records.push({ gstin: ctin, trade_name: sup.trdnm ?? null, invoice_number: String(inv.inum ?? ""), invoice_date: parseDate(inv.dt),
        taxable, igst, cgst, sgst, total: num(inv.val) || Math.round((taxable + igst + cgst + sgst) * 100) / 100 });
    }
  }
  return { records, period };
}

const HEADER_KEYS: [keyof TwoB, string[]][] = [
  ["gstin", ["gstin"]], ["trade_name", ["trade", "legal name", "supplier name"]], ["invoice_number", ["invoice number", "invoice no", "inum"]],
  ["invoice_date", ["invoice date", "date"]], ["total", ["invoice value", "inv value"]], ["taxable", ["taxable"]],
  ["igst", ["integrated", "igst"]], ["cgst", ["central", "cgst"]], ["sgst", ["state/ut", "state", "sgst", "utgst"]],
];

export async function parseExcel(buf: Uint8Array): Promise<{ records: TwoB[]; period: string | null }> {
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(Buffer.from(buf) as any);
  } catch (e: any) {
    throw new TwoBError(`Could not open the Excel file: ${e.message}`);
  }
  const ws = wb.worksheets.find((s) => s.name.trim().toUpperCase() === "B2B") ?? wb.worksheets[0];
  const rows: unknown[][] = [];
  ws.eachRow({ includeEmpty: true }, (row, n) => { rows[n - 1] = (row.values as unknown[]).slice(1).map((v: any) => (v && typeof v === "object" && "result" in v ? v.result : v)); });
  const headerIdx = rows.slice(0, 15).findIndex((r) => r?.some((c) => c && String(c).toLowerCase().includes("gstin")));
  if (headerIdx < 0) throw new TwoBError("Could not find a header row with a 'GSTIN' column.");
  const width = Math.max(...rows.map((r) => r?.length ?? 0));
  const head = Array.from({ length: width }, (_, k) =>
    [rows[headerIdx]?.[k], rows[headerIdx + 1]?.[k]].filter(Boolean).map(String).join(" ").toLowerCase());
  const cols: Partial<Record<keyof TwoB, number>> = {};
  for (const [key, needles] of HEADER_KEYS) {
    const k = head.findIndex((h, i) => !Object.values(cols).includes(i) && needles.some((n) => h.includes(n)) && !(key === "invoice_date" && h.includes("number")));
    if (k >= 0) cols[key] = k;
  }
  if (cols.gstin === undefined || cols.invoice_number === undefined) throw new TwoBError("Could not find the GSTIN and invoice number columns.");
  const records: TwoB[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    if (!r) continue;
    const g = gst.normalize(r[cols.gstin] ? String(r[cols.gstin]) : null);
    if (!g || !gst.GSTIN_RE.test(g)) continue;
    const get = (k: keyof TwoB) => (cols[k] !== undefined ? r[cols[k]!] : null);
    const taxable = num(get("taxable")), igst = num(get("igst")), cgst = num(get("cgst")), sgst = num(get("sgst"));
    records.push({ gstin: g, trade_name: (get("trade_name") as string) ?? null, invoice_number: String(get("invoice_number") ?? ""),
      invoice_date: parseDate(get("invoice_date")), taxable, igst, cgst, sgst,
      total: num(get("total")) || Math.round((taxable + igst + cgst + sgst) * 100) / 100 });
  }
  return { records, period: null };
}

export async function parseFile(filename: string, buf: Uint8Array) {
  const name = filename.toLowerCase();
  let parsed;
  if (name.endsWith(".json")) parsed = parseJson(buf);
  else if (name.endsWith(".xlsx") || name.endsWith(".xlsm")) parsed = await parseExcel(buf);
  else throw new TwoBError("Upload the GSTR-2B as .json or .xlsx");
  if (!parsed.records.length) throw new TwoBError("No B2B invoices found in this file.");
  return parsed;
}

export function inferPeriod(p: { records: TwoB[]; period: string | null }) {
  if (p.period) return p.period;
  const months = p.records.map((r) => r.invoice_date?.slice(0, 7)).filter(Boolean) as string[];
  if (!months.length) return new Date().toISOString().slice(0, 7);
  const counts = new Map<string, number>();
  months.forEach((m) => counts.set(m, (counts.get(m) ?? 0) + 1));
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export async function booksForPeriod(period: string) {
  const [y, m] = period.split("-").map(Number);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const end = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const db = await getDb();
  return db.query("SELECT * FROM invoices WHERE invoice_date >= $1 AND invoice_date < $2 AND status IN ('approved','needs_review') ORDER BY invoice_date, id", [start, end]);
}

function similarity(a: string, b: string) {
  // Ratcliff/Obershelp-like ratio via longest common subsequence length
  if (!a.length && !b.length) return 1;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return (2 * dp[a.length][b.length]) / (a.length + b.length);
}

const daysBetween = (a: string, b: string) => Math.abs(+new Date(a) - +new Date(b)) / 86_400_000;
type Amounts = { taxable: number; igst: number; cgst: number; sgst: number; total: number };
const tax = (a: Amounts) => a.igst + a.cgst + a.sgst;

export function reconcile(books: any[], twob: TwoB[]) {
  const rows: any[] = [];
  const unmatched = new Map(books.map((b) => [b.id, b]));
  const byKey = new Map<string, any>();
  for (const b of books) { const k = `${b.vendor_gstin}|${normNumber(b.invoice_number)}`; if (!byKey.has(k)) byKey.set(k, b); }
  const mineOf = (b: any): Amounts => ({ taxable: +b.subtotal || 0, igst: +b.igst || 0, cgst: +b.cgst || 0, sgst: +b.sgst || 0, total: +b.total || 0 });

  for (const rec of twob) {
    let inv = byKey.get(`${rec.gstin}|${normNumber(rec.invoice_number)}`);
    if (inv && !unmatched.has(inv.id)) inv = undefined;
    let note: string | null = null;
    if (!inv) {
      let best: any = null, bestScore = 0;
      for (const c of unmatched.values()) {
        if (c.vendor_gstin !== rec.gstin) continue;
        let score = similarity(normNumber(c.invoice_number), normNumber(rec.invoice_number));
        if (Math.abs((+c.total || 0) - rec.total) <= TOL && c.invoice_date && rec.invoice_date && daysBetween(c.invoice_date, rec.invoice_date) <= 3) score = Math.max(score, 0.9);
        if (score > bestScore) { best = c; bestScore = score; }
      }
      if (best && bestScore >= 0.8) { inv = best; note = "Matched by similar invoice number / same amount"; }
    }
    const two: Amounts = { taxable: rec.taxable, igst: rec.igst, cgst: rec.cgst, sgst: rec.sgst, total: rec.total };
    if (!inv) {
      rows.push({ status: "missing_in_books", gstin: rec.gstin, vendor: rec.trade_name, invoice_number_books: null, invoice_number_2b: rec.invoice_number,
        date: rec.invoice_date, books: null, twob: two, diffs: [], invoice_id: null, note: "In GSTR-2B but not uploaded to Bahi" });
      continue;
    }
    unmatched.delete(inv.id);
    const mine = mineOf(inv);
    const labels: [keyof Amounts, string][] = [["taxable", "Taxable value"], ["igst", "IGST"], ["cgst", "CGST"], ["sgst", "SGST"], ["total", "Total"]];
    const diffs = labels.filter(([k]) => Math.abs(mine[k] - two[k]) > TOL).map(([k, l]) => `${l}: ₹${indianFormat(mine[k])} in books vs ₹${indianFormat(two[k])} in 2B`);
    rows.push({ status: diffs.length ? "mismatch" : "matched", gstin: rec.gstin, vendor: inv.vendor_name ?? rec.trade_name,
      invoice_number_books: inv.invoice_number, invoice_number_2b: rec.invoice_number, date: inv.invoice_date ?? rec.invoice_date,
      books: mine, twob: two, diffs, invoice_id: inv.id, note });
  }
  for (const inv of unmatched.values()) {
    rows.push({ status: "missing_in_2b", gstin: inv.vendor_gstin, vendor: inv.vendor_name, invoice_number_books: inv.invoice_number, invoice_number_2b: null,
      date: inv.invoice_date, books: mineOf(inv), twob: null, diffs: [], invoice_id: inv.id, note: "Supplier has not filed this invoice: input tax credit at risk" });
  }
  const order: Record<string, number> = { mismatch: 0, missing_in_2b: 1, missing_in_books: 2, matched: 3 };
  rows.sort((a, b) => order[a.status] - order[b.status] || String(a.date ?? "").localeCompare(String(b.date ?? "")));
  const count = (s: string) => rows.filter((r) => r.status === s).length;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const summary = {
    matched: count("matched"), mismatch: count("mismatch"), missing_in_2b: count("missing_in_2b"), missing_in_books: count("missing_in_books"),
    itc_in_2b: r2(rows.filter((r) => r.twob).reduce((a, r) => a + tax(r.twob), 0)),
    itc_matched: r2(rows.filter((r) => r.status === "matched").reduce((a, r) => a + tax(r.twob), 0)),
    itc_at_risk: r2(rows.filter((r) => r.status === "missing_in_2b").reduce((a, r) => a + tax(r.books), 0)),
    books_count: books.length, twob_count: twob.length,
  };
  return { summary, rows };
}

export async function exportRunXlsx(summary: any, rows: any[], period: string): Promise<Buffer> {
  const labels: Record<string, string> = { matched: "Matched", mismatch: "Mismatch", missing_in_2b: "Missing in 2B", missing_in_books: "Missing in books" };
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Reconciliation");
  ws.addRow([`GSTR-2B reconciliation for ${period}`]);
  ws.addRow([`Matched ${summary.matched} · Mismatch ${summary.mismatch} · Missing in 2B ${summary.missing_in_2b} · Missing in books ${summary.missing_in_books} · ITC at risk ₹${indianFormat(summary.itc_at_risk)}`]);
  ws.addRow([]);
  const header = ws.addRow(["Status", "Supplier GSTIN", "Supplier", "Invoice no (books)", "Invoice no (2B)", "Date", "Taxable (books)", "Tax (books)", "Total (books)", "Taxable (2B)", "Tax (2B)", "Total (2B)", "Differences"]);
  header.font = { bold: true };
  for (const r of rows) {
    const b = r.books, t = r.twob;
    ws.addRow([labels[r.status], r.gstin, r.vendor, r.invoice_number_books, r.invoice_number_2b, r.date,
      b?.taxable ?? null, b ? Math.round(tax(b) * 100) / 100 : null, b?.total ?? null,
      t?.taxable ?? null, t ? Math.round(tax(t) * 100) / 100 : null, t?.total ?? null, r.diffs.join("; ") || r.note]);
  }
  [7, 8, 9, 10, 11, 12].forEach((i) => { ws.getColumn(i).numFmt = "#,##,##0.00"; });
  ws.columns.forEach((c) => { c.width = 18; });
  ws.getColumn(13).width = 60;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
