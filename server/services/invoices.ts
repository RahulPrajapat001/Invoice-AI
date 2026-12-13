/**
 * Invoice storage + the processing pipeline.
 *
 *   upload -> saved with status "queued" (reply instantly)
 *   processInvoice(id): read PDF -> AI extraction (+ vendor hints) -> learned fixes
 *                       -> validation + vendor insights -> duplicate check -> approved | needs_review
 *
 * There is no always-running worker on Vercel. Instead the browser asks the server to process
 * queued invoices one by one (POST /api/jobs/run), and a scheduled job does the same for invoices
 * that arrive by email. Each call is short, well inside Vercel's time limit.
 */
import { createHash } from "crypto";
import { config } from "../config";
import { getDb, type Queryable } from "../db";
import type { ExtractedInvoice, InvoiceUpdate } from "../schemas";
import { ExtractionError, extract } from "./extractor";
import { normalize } from "./gstin";
import { LLMRateLimited, LLMUnavailable } from "./llm";
import { readPdf } from "./pdf";
import { validate } from "./validator";
import { applyLearnedFixes, hintsForText, recordCorrections, snapshot, vendorInsights } from "./vendorMemory";

const SUMMARY_COLS = "id, status, source, original_filename, vendor_name, vendor_gstin, invoice_number, invoice_date, total, issues, created_at";
const DETAIL_COLS = `${SUMMARY_COLS}, buyer_name, buyer_gstin, subtotal, cgst, sgst, igst, extraction_method, error, duplicate_of, notes,
  tally_exported_at, processed_at, reviewed_at, attempts, file_size`;

export class NotFound extends Error {}
export class Conflict extends Error {}
export class BadRequest extends Error {}

export async function getInvoice(id: number, q?: Queryable) {
  const db = q ?? (await getDb());
  const [inv] = await db.query(`SELECT ${DETAIL_COLS} FROM invoices WHERE id = $1`, [id]);
  if (!inv) throw new NotFound("Invoice not found");
  inv.items = await db.query("SELECT id, description, hsn_code, qty, rate, amount FROM invoice_items WHERE invoice_id = $1 ORDER BY id", [id]);
  return inv;
}

export async function getFile(id: number): Promise<{ data: Uint8Array; filename: string }> {
  const db = await getDb();
  const [row] = await db.query("SELECT f.data, i.original_filename FROM invoice_files f JOIN invoices i ON i.id = f.invoice_id WHERE f.invoice_id = $1", [id]);
  if (!row) throw new NotFound("File not found");
  return { data: new Uint8Array(row.data), filename: row.original_filename };
}

export async function listInvoices(opts: { status?: string | null; q?: string | null; limit?: number; offset?: number }) {
  const db = await getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.status && opts.status !== "all") { params.push(opts.status); where.push(`status = $${params.length}`); }
  if (opts.q) {
    params.push(`%${opts.q}%`);
    const p = `$${params.length}`;
    where.push(`(vendor_name ILIKE ${p} OR invoice_number ILIKE ${p} OR vendor_gstin ILIKE ${p} OR original_filename ILIKE ${p})`);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM invoices ${w}`, params);
  const limit = Math.min(opts.limit ?? 50, 200), offset = opts.offset ?? 0;
  const items = await db.query(`SELECT ${SUMMARY_COLS} FROM invoices ${w} ORDER BY id DESC LIMIT ${limit} OFFSET ${offset}`, params);
  return { total: n, items };
}

export function safeName(name: string) {
  const base = (name || "invoice.pdf").split(/[\\/]/).pop() || "invoice.pdf";
  return base.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120) || "invoice.pdf";
}

export async function saveUpload(data: Uint8Array, filename: string, source: "upload" | "email" = "upload") {
  const db = await getDb();
  const hash = createHash("sha256").update(data).digest("hex");
  const [existing] = await db.query("SELECT id FROM invoices WHERE file_hash = $1 ORDER BY id LIMIT 1", [hash]);
  const inv = await db.tx(async (q) => {
    const [row] = await q.query(
      "INSERT INTO invoices (status, source, original_filename, file_hash, file_size) VALUES ('queued', $1, $2, $3, $4) RETURNING id, status, original_filename",
      [source, safeName(filename), hash, data.length]);
    await q.query("INSERT INTO invoice_files (invoice_id, data) VALUES ($1, $2)", [row.id, Buffer.from(data)]);
    return row;
  });
  return { id: inv.id as number, filename: inv.original_filename as string, status: inv.status as string, duplicate_file_of: existing ? (existing.id as number) : null };
}

async function writeExtraction(q: Queryable, id: number, d: Record<string, any>) {
  await q.query(
    `UPDATE invoices SET vendor_name=$2, vendor_gstin=$3, buyer_name=$4, buyer_gstin=$5, invoice_number=$6, invoice_date=$7,
       subtotal=$8, cgst=$9, sgst=$10, igst=$11, total=$12 WHERE id=$1`,
    [id, d.vendor_name?.trim() ?? null, normalize(d.vendor_gstin), d.buyer_name?.trim() || null, normalize(d.buyer_gstin),
      d.invoice_number?.trim() ?? null, d.invoice_date, d.subtotal, d.cgst ?? 0, d.sgst ?? 0, d.igst ?? 0, d.total]);
  await q.query("DELETE FROM invoice_items WHERE invoice_id = $1", [id]);
  for (const it of d.items ?? []) {
    await q.query("INSERT INTO invoice_items (invoice_id, description, hsn_code, qty, rate, amount) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, it.description, it.hsn_code ?? null, it.qty, it.rate, it.amount]);
  }
}

function toExtracted(inv: Record<string, any>): ExtractedInvoice {
  return {
    vendor_name: inv.vendor_name ?? "", vendor_gstin: inv.vendor_gstin, buyer_name: inv.buyer_name, buyer_gstin: inv.buyer_gstin,
    invoice_number: inv.invoice_number ?? "", invoice_date: inv.invoice_date,
    items: inv.items.map((i: any) => ({ description: i.description, hsn_code: i.hsn_code, qty: Number(i.qty), rate: Number(i.rate), amount: Number(i.amount) })),
    subtotal: Number(inv.subtotal ?? 0), cgst: Number(inv.cgst ?? 0), sgst: Number(inv.sgst ?? 0), igst: Number(inv.igst ?? 0), total: Number(inv.total ?? 0),
  };
}

export async function rememberVendor(q: Queryable, inv: Record<string, any>) {
  if (!inv.vendor_gstin || !inv.vendor_name) return;
  await q.query(
    `INSERT INTO vendors (gstin, name, invoice_count, last_seen) VALUES ($1, $2, 1, now())
     ON CONFLICT (gstin) DO UPDATE SET invoice_count = vendors.invoice_count + 1, last_seen = now()`,
    [inv.vendor_gstin, inv.vendor_name]);
}

/** Run every rule and set the status. Used after AI extraction AND after human edits. */
export async function revalidate(q: Queryable, id: number) {
  const inv = await getInvoice(id, q);
  const issues = validate(toExtracted(inv));
  issues.push(...(await vendorInsights(q, inv)));
  let dup: any = null;
  if (inv.vendor_gstin && inv.invoice_number) {
    [dup] = await q.query(
      "SELECT id FROM invoices WHERE id <> $1 AND vendor_gstin = $2 AND invoice_number = $3 AND status NOT IN ('rejected','failed') ORDER BY id LIMIT 1",
      [id, inv.vendor_gstin, inv.invoice_number]);
  }
  if (dup) issues.unshift(`Possible duplicate of invoice #${dup.id} (same vendor GSTIN and invoice number)`);
  const status = issues.length ? "needs_review" : "approved";
  await q.query("UPDATE invoices SET issues = $2, status = $3, duplicate_of = $4 WHERE id = $1", [id, JSON.stringify(issues), status, dup?.id ?? null]);
  if (status === "approved") await rememberVendor(q, inv);
}

/** Atomically take an invoice for processing, so two requests never process the same one. */
async function claim(id: number): Promise<boolean> {
  const db = await getDb();
  const rows = await db.query(
    `UPDATE invoices SET status = 'processing', attempts = attempts + 1, processing_started_at = now()
     WHERE id = $1 AND (status = 'queued' OR (status = 'processing' AND processing_started_at < now() - interval '5 minutes'))
     RETURNING id`, [id]);
  return rows.length > 0;
}

export async function processInvoice(id: number): Promise<{ id: number; status: string; error?: string; rate_limited?: boolean }> {
  if (!(await claim(id))) {
    const [row] = await (await getDb()).query("SELECT status FROM invoices WHERE id = $1", [id]);
    if (!row) throw new NotFound("Invoice not found");
    return { id, status: row.status };
  }
  const db = await getDb();
  try {
    const { data } = await getFile(id);
    const content = await readPdf(data);
    const hints = config().provider !== "demo" && !content.isScanned ? await hintsForText(db, content.text) : null;
    const result = await extract({ text: content.text, pdf: data, isScanned: content.isScanned, hints });

    await db.tx(async (q) => {
      const d: Record<string, any> = { ...result.data, id, vendor_gstin: normalize(result.data.vendor_gstin) };
      const notes = await applyLearnedFixes(q, d);
      await writeExtraction(q, id, d);
      await q.query(
        "UPDATE invoices SET raw_llm_json = $2, extraction_method = $3, processed_at = now(), error = NULL, notes = $4 WHERE id = $1",
        [id, JSON.stringify(result.raw ?? null), result.method, notes.length ? JSON.stringify(notes) : null]);
      await revalidate(q, id);
    });
    const [row] = await db.query("SELECT status FROM invoices WHERE id = $1", [id]);
    return { id, status: row.status };
  } catch (e: any) {
    const message = e?.message ?? String(e);
    if (e instanceof LLMRateLimited) {
      // Free-tier limit hit: put it back in the queue without using up one of its attempts.
      await db.query("UPDATE invoices SET status = 'queued', attempts = GREATEST(attempts - 1, 0), error = $2 WHERE id = $1", [id, message]);
      return { id, status: "queued", error: message, rate_limited: true };
    }
    const [row] = await db.query("SELECT attempts FROM invoices WHERE id = $1", [id]);
    const final = e instanceof ExtractionError || e instanceof LLMUnavailable || (row?.attempts ?? 0) >= config().maxAttempts;
    await db.query("UPDATE invoices SET status = $2, error = $3 WHERE id = $1",
      [id, final ? "failed" : "queued", final ? message : `Attempt ${row?.attempts} failed, will retry: ${message}`]);
    return { id, status: final ? "failed" : "queued", error: message };
  }
}

/** Process queued invoices until the time budget runs out (called by the browser and by cron). */
export async function processPending(opts: { limit?: number; budgetMs?: number } = {}) {
  const db = await getDb();
  const started = Date.now();
  const limit = opts.limit ?? 5, budget = opts.budgetMs ?? 45_000;
  const rows = await db.query(
    `SELECT id FROM invoices WHERE status = 'queued' OR (status = 'processing' AND processing_started_at < now() - interval '5 minutes')
     ORDER BY id LIMIT ${limit}`);
  const done = [];
  for (const { id } of rows) {
    if (Date.now() - started > budget) break;
    const r = await processInvoice(id);
    done.push(r);
    if (r.rate_limited) return { processed: done, remaining: await countQueued(), retry_after_ms: 30_000 };
  }
  return { processed: done, remaining: await countQueued(), retry_after_ms: 0 };
}

async function countQueued(): Promise<number> {
  const [{ n }] = await (await getDb()).query("SELECT COUNT(*) AS n FROM invoices WHERE status = 'queued'");
  return Number(n);
}

export async function updateInvoice(id: number, body: InvoiceUpdate) {
  const db = await getDb();
  const inv = await getInvoice(id);
  if (inv.status === "queued" || inv.status === "processing") throw new Conflict("Invoice is still being processed");
  if (!inv.invoice_date && !body.invoice_date) throw new BadRequest("Invoice has no data yet; reprocess it first");
  const before = snapshot(inv);
  await db.tx(async (q) => {
    const merged: Record<string, any> = { ...inv };
    for (const [k, v] of Object.entries(body)) if (v !== undefined && k !== "items") merged[k] = v;
    merged.vendor_gstin = normalize(merged.vendor_gstin);
    merged.buyer_gstin = normalize(merged.buyer_gstin);
    if (body.items) merged.items = body.items;
    await writeExtraction(q, id, merged);
    await recordCorrections(q, { ...merged, id }, before); // vendor memory: learn from the fix
    await revalidate(q, id);
    await q.query("UPDATE invoices SET reviewed_at = now() WHERE id = $1", [id]);
  });
  return getInvoice(id);
}

export async function setStatus(id: number, action: "approve" | "reject" | "reprocess") {
  const db = await getDb();
  const inv = await getInvoice(id);
  if (action === "approve") {
    if (!inv.invoice_date) throw new BadRequest("Cannot approve an invoice with no extracted data");
    await db.tx(async (q) => {
      await q.query("UPDATE invoices SET status = 'approved', reviewed_at = now() WHERE id = $1", [id]);
      await rememberVendor(q, inv);
    });
  } else if (action === "reject") {
    await db.query("UPDATE invoices SET status = 'rejected', reviewed_at = now() WHERE id = $1", [id]);
  } else {
    await db.query("UPDATE invoices SET status = 'queued', error = NULL, attempts = 0 WHERE id = $1", [id]);
  }
  return getInvoice(id);
}

export async function deleteInvoice(id: number) {
  const db = await getDb();
  const rows = await db.query("DELETE FROM invoices WHERE id = $1 RETURNING id", [id]);
  if (!rows.length) throw new NotFound("Invoice not found");
}
