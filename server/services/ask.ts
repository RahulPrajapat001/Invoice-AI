/**
 * Ask your books: plain-English questions about the invoice data.
 *   question -> SQL (written by the AI, or by simple rules in demo mode)
 *            -> SAFETY CHECKS -> run in a READ ONLY transaction -> rows -> short answer (+ chart hint)
 *
 * Safety (never run AI-written SQL with write access):
 *  1. validateSql(): one statement, SELECT/WITH only, no write keywords, no comments, allowed tables only.
 *  2. The database itself enforces READ ONLY + a 5-second statement timeout.
 *  3. Results are capped with LIMIT.
 */
import { getDb } from "../db";
import { indianFormat, todayIso } from "./format";
import { completeJson, providerName } from "./llm";

const MAX_ROWS = 200;
const ALLOWED_TABLES = new Set(["invoices", "invoice_items", "vendors"]);
const ALLOWED_COLUMNS = new Set(["invoice_date", "created_at", "processed_at", "reviewed_at", "last_seen", "vendor_name", "invoice_number", "vendor_gstin", "description"]);
const FORBIDDEN = /\b(insert|update|delete|drop|alter|create|replace|attach|detach|pragma|vacuum|grant|revoke|truncate|copy|exec|execute|merge|into|call|do|lock|listen|notify|set_config|current_setting|dblink|lo_\w+|pg_\w+|information_schema|invoice_files|settings|corrections|recon_runs)\b/i;

export const SCHEMA_DOC = `Tables (PostgreSQL, read-only):
invoices(id, status TEXT  -- 'approved' | 'needs_review' | 'queued' | 'processing' | 'rejected' | 'failed',
         source, original_filename, vendor_name, vendor_gstin, buyer_name, buyer_gstin,
         invoice_number, invoice_date DATE, subtotal NUMERIC  -- taxable value before GST,
         cgst NUMERIC, sgst NUMERIC, igst NUMERIC, total NUMERIC  -- grand total incl. GST,
         created_at TIMESTAMPTZ)
invoice_items(id, invoice_id -> invoices.id, description, hsn_code, qty NUMERIC, rate NUMERIC, amount NUMERIC)
vendors(id, gstin, name, invoice_count)
Notes: GST paid = cgst + sgst + igst. Money is in Indian rupees.
Use status = 'approved' for spend / GST figures unless the question says otherwise.
The Indian financial year runs April to March; Q1 = Apr-Jun.`;

export class AskError extends Error {}

export function validateSql(sql: string): string {
  const s = (sql ?? "").trim().replace(/;\s*$/, "").trim();
  if (!s) throw new AskError("Empty query");
  if (s.includes(";")) throw new AskError("Only one SQL statement is allowed");
  if (s.includes("--") || s.includes("/*")) throw new AskError("SQL comments are not allowed");
  if (!/^(select|with)\b/i.test(s)) throw new AskError("Only SELECT queries are allowed");
  const bad = s.match(FORBIDDEN);
  if (bad) throw new AskError(`Keyword not allowed: ${bad[0]}`);
  const ctes = new Set([...s.matchAll(/(?:\bwith\s+|,\s*)([a-zA-Z_]\w*)\s+as\s*\(/gi)].map((m) => m[1].toLowerCase()));
  for (const m of s.matchAll(/\b(?:from|join)\s+([a-zA-Z_][\w.]*)/gi)) {
    const name = m[1].toLowerCase();
    if (!ALLOWED_TABLES.has(name) && !ctes.has(name) && !ALLOWED_COLUMNS.has(name)) throw new AskError(`Table not allowed: ${m[1]}`);
  }
  return s;
}

export async function runReadonly(sql: string, params: unknown[] = []) {
  const safe = validateSql(sql);
  const db = await getDb();
  try {
    const { rows, fields } = await db.readOnly(`SELECT * FROM (${safe}) AS q LIMIT ${MAX_ROWS}`, params, 5000);
    return { columns: fields, rows: rows.map((r) => fields.map((f) => (r as any)[f])) };
  } catch (e: any) {
    throw new AskError(`Query failed: ${e?.message ?? e}`);
  }
}

// ---------- periods (Indian financial year) ----------
const iso = (d: Date) => d.toISOString().slice(0, 10);
const ymd = (y: number, m: number) => iso(new Date(Date.UTC(y, m, 1))); // m: 0-based, may overflow
export function parsePeriod(q: string, today: string): [string, string, string] | null {
  const t = new Date(today + "T00:00:00Z");
  const y = t.getUTCFullYear(), m = t.getUTCMonth();
  if (q.includes("last month")) return [ymd(y, m - 1), ymd(y, m), "last month"];
  if (q.includes("this month")) return [ymd(y, m), ymd(y, m + 1), "this month"];
  const qStartMonth = m - ((m - 3 + 12) % 3);
  if (q.includes("last quarter")) return [ymd(y, qStartMonth - 3), ymd(y, qStartMonth), "last quarter"];
  if (q.includes("quarter")) return [ymd(y, qStartMonth), ymd(y, qStartMonth + 3), "this quarter"];
  const fyStart = m >= 3 ? y : y - 1;
  if (q.includes("last year") || q.includes("last financial year")) return [ymd(fyStart - 1, 3), ymd(fyStart, 3), "last financial year"];
  if (q.includes("this year") || q.includes("financial year") || / fy\b/.test(q)) return [ymd(fyStart, 3), ymd(fyStart + 1, 3), "this financial year"];
  return null;
}

const rs = (x: unknown) => "₹" + indianFormat(Number(x ?? 0));

interface Plan { title: string; sql: string; params: unknown[]; chart: { type: "bar" | "line"; x: string; y: string } | null; answer?: (cols: string[], rows: any[][]) => string }

async function findVendor(q: string): Promise<[string, string] | null> {
  const db = await getDb();
  const rows = await db.query(
    "SELECT gstin, name FROM vendors UNION SELECT DISTINCT vendor_gstin AS gstin, vendor_name AS name FROM invoices WHERE vendor_gstin IS NOT NULL AND vendor_name IS NOT NULL");
  let best: [string, string] | null = null;
  for (const r of rows) {
    const words = (r.name.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w: string) => w.length >= 4);
    if (q.includes(r.name.toLowerCase()) || (words.length && q.includes(words[0])) || q.includes(r.gstin.toLowerCase())) best = [r.gstin, r.name];
  }
  return best;
}

export async function demoPlan(question: string, today: string): Promise<Plan | null> {
  const q = ` ${question.toLowerCase().trim()} `;
  const period = parsePeriod(q, today);
  const params: unknown[] = [];
  let where = "", label = "";
  const p = (v: unknown) => { params.push(v); return `$${params.length}`; };
  if (period) { where = ` AND invoice_date >= ${p(period[0])} AND invoice_date < ${p(period[1])}`; label = ` (${period[2]})`; }

  const vendor = await findVendor(q);
  if (vendor && /\b(gst|tax|spend|spent|paid|pay|total|purchase|bought|how much)\b/.test(q)) {
    const g = p(vendor[0]);
    return { title: `${vendor[1]}${label}`, chart: null, params,
      sql: `SELECT vendor_name, COUNT(*) AS invoices, ROUND(SUM(subtotal), 2) AS taxable, ROUND(SUM(cgst + sgst + igst), 2) AS gst, ROUND(SUM(total), 2) AS total
            FROM invoices WHERE status = 'approved' AND vendor_gstin = ${g}${where} GROUP BY vendor_name`,
      answer: (_c, rows) => (rows.length ? `For ${vendor[1]}${label}: ${rows[0][1]} approved invoice(s), GST paid ${rs(rows[0][3])}, total ${rs(rows[0][4])}.` : `No approved invoices from ${vendor[1]}${label}.`) };
  }
  if (/\b(review|check|flagged|problem|wrong|issue)/.test(q)) {
    return { title: "Invoices that need a look", chart: null, params,
      sql: `SELECT id, vendor_name, invoice_number, invoice_date, total FROM invoices WHERE status = 'needs_review'${where} ORDER BY invoice_date DESC`,
      answer: (_c, rows) => (rows.length ? `${rows.length} invoice(s) need a look${label}.` : `Nothing needs review${label}.`) };
  }
  const m = q.match(/(above|over|more than|greater than|bigger than|>)\s*(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand|lakhs?|l|cr|crore)?\b/);
  if (m) {
    const mult: Record<string, number> = { k: 1e3, thousand: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7 };
    const n = parseFloat(m[2].replace(/,/g, "")) * (mult[m[3] ?? ""] ?? 1);
    const np = p(n);
    return { title: `Invoices above ${rs(n)}${label}`, chart: null, params,
      sql: `SELECT id, vendor_name, invoice_number, invoice_date, status, total FROM invoices WHERE total > ${np} AND status NOT IN ('rejected', 'failed')${where} ORDER BY total DESC`,
      answer: (_c, rows) => `${rows.length} invoice(s) above ${rs(n)}${label}.` };
  }
  if (/\b(top|biggest|largest|most|main)\b.*\b(vendors?|suppliers?)\b|\b(vendor|supplier)s? .*\b(most|top)\b/.test(q)) {
    return { title: `Top vendors by approved spend${label}`, chart: { type: "bar", x: "vendor_name", y: "total" }, params,
      sql: `SELECT vendor_name, COUNT(*) AS invoices, ROUND(SUM(total), 2) AS total FROM invoices WHERE status = 'approved'${where} GROUP BY vendor_name ORDER BY total DESC LIMIT 10`,
      answer: (_c, rows) => (rows.length ? `Your biggest supplier${label} is ${rows[0][0]} with ${rs(rows[0][2])} across ${rows[0][1]} invoice(s).` : "No approved invoices yet.") };
  }
  if (/\b(month|monthly|trend|over time|by month)\b/.test(q)) {
    return { title: "Approved purchases by month", chart: { type: "line", x: "month", y: "total" }, params,
      sql: `SELECT substr(CAST(invoice_date AS TEXT), 1, 7) AS month, COUNT(*) AS invoices, ROUND(SUM(total), 2) AS total, ROUND(SUM(cgst + sgst + igst), 2) AS gst
            FROM invoices WHERE status = 'approved' AND invoice_date IS NOT NULL${where} GROUP BY month ORDER BY month`,
      answer: (_c, rows) => (rows.length ? `Purchases over ${rows.length} month(s); latest month ${rows[rows.length - 1][0]}: ${rs(rows[rows.length - 1][2])}.` : "No approved invoices yet.") };
  }
  if (/\b(gst|tax|itc|cgst|sgst|igst)\b/.test(q)) {
    return { title: `GST on approved invoices${label}`, chart: null, params,
      sql: `SELECT COUNT(*) AS invoices, ROUND(SUM(cgst), 2) AS cgst, ROUND(SUM(sgst), 2) AS sgst, ROUND(SUM(igst), 2) AS igst, ROUND(SUM(cgst + sgst + igst), 2) AS total_gst
            FROM invoices WHERE status = 'approved'${where}`,
      answer: (_c, rows) => (rows[0]?.[0] ? `Total GST on approved invoices${label}: ${rs(rows[0][4])} (CGST ${rs(rows[0][1])}, SGST ${rs(rows[0][2])}, IGST ${rs(rows[0][3])}).` : `No approved invoices${label}.`) };
  }
  if (/\b(spend|spent|purchases?|bought|total)\b/.test(q)) {
    return { title: `Total approved purchases${label}`, chart: null, params,
      sql: `SELECT COUNT(*) AS invoices, ROUND(SUM(subtotal), 2) AS taxable, ROUND(SUM(total), 2) AS total FROM invoices WHERE status = 'approved'${where}`,
      answer: (_c, rows) => (rows[0]?.[0] ? `Approved purchases${label}: ${rs(rows[0][2])} across ${rows[0][0]} invoice(s).` : `No approved invoices${label}.`) };
  }
  if (/\b(how many|count|number of)\b/.test(q) || q.includes("status")) {
    return { title: "Invoices by status", chart: { type: "bar", x: "status", y: "invoices" }, params,
      sql: `SELECT status, COUNT(*) AS invoices FROM invoices WHERE 1 = 1${where} GROUP BY status ORDER BY invoices DESC`,
      answer: (_c, rows) => `${rows.reduce((a, r) => a + Number(r[1]), 0)} invoice(s)${label}: ${rows.map((r) => `${r[1]} ${String(r[0]).replace(/_/g, " ")}`).join(", ")}.` };
  }
  return null;
}

export const DEMO_HELP = `In demo mode I understand questions like: "How much GST did we pay this quarter?", "Which invoices need review?", "Top vendors", "Invoices above ₹50,000", "Purchases by month", "How much did we spend with Malnad Spices?". Add a GEMINI_API_KEY to ask anything.`;

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    sql: { type: "string", description: "One read-only PostgreSQL SELECT query" },
    title: { type: "string", description: "Short title for the result" },
    chart_type: { type: "string", enum: ["bar", "line", "none"] },
    chart_x: { type: "string", description: "Column for the x axis / labels, or empty" },
    chart_y: { type: "string", description: "Numeric column for the y axis, or empty" },
  },
  required: ["sql", "title", "chart_type"],
};

async function aiPlan(question: string, today: string, error?: string): Promise<Plan> {
  const system = `You turn questions about a business's purchase invoices into ONE read-only PostgreSQL SELECT query.\n${SCHEMA_DOC}\nToday is ${today}. Never modify data. No comments. Name aggregate columns clearly. Suggest a bar chart for categories, line for time, none for single values.`;
  const user = error ? `${question}\n\nYour previous query failed: ${error}. Fix it.` : question;
  const plan: any = await completeJson({ system, parts: [{ text: user }], schema: PLAN_SCHEMA, name: "sql_plan", maxTokens: 1500 });
  const chart = (plan.chart_type === "bar" || plan.chart_type === "line") && plan.chart_x && plan.chart_y ? { type: plan.chart_type, x: plan.chart_x, y: plan.chart_y } : null;
  return { sql: String(plan.sql ?? ""), title: plan.title || "Result", chart, params: [] };
}

async function aiAnswer(question: string, columns: string[], rows: any[][]): Promise<string> {
  const preview = rows.slice(0, 25).map((r) => r.join(", ")).join("\n");
  const out: any = await completeJson({
    system: "Answer the question in 1-2 short sentences using ONLY the query result. Write money as ₹ with Indian digit grouping. If the result is empty, say so.",
    parts: [{ text: `Question: ${question}\nColumns: ${columns.join(", ")}\nRows (${rows.length} total):\n${preview}` }],
    schema: { type: "object", properties: { answer: { type: "string" } }, required: ["answer"] }, name: "answer", maxTokens: 400,
  });
  return String(out.answer ?? "");
}

export async function ask(questionRaw: string, today = todayIso()) {
  const question = (questionRaw ?? "").trim();
  if (!question) throw new AskError("Type a question first");
  if (question.length > 500) throw new AskError("Please keep the question under 500 characters");

  if (providerName() !== "demo") {
    let plan = await aiPlan(question, today);
    let result;
    try {
      result = await runReadonly(plan.sql, plan.params);
    } catch (e: any) {
      plan = await aiPlan(question, today, e?.message ?? String(e)); // one retry with the error
      result = await runReadonly(plan.sql, plan.params);
    }
    const answer = await aiAnswer(question, result.columns, result.rows);
    return { mode: "ai", answer, title: plan.title, columns: result.columns, rows: result.rows, chart: plan.chart, sql: plan.sql };
  }
  const plan = await demoPlan(question, today);
  if (!plan) return { mode: "demo", answer: DEMO_HELP, title: null, columns: [], rows: [], chart: null, sql: null };
  const result = await runReadonly(plan.sql, plan.params);
  return { mode: "demo", answer: plan.answer!(result.columns, result.rows), title: plan.title, columns: result.columns, rows: result.rows, chart: plan.chart, sql: plan.sql.replace(/\s+/g, " ").trim() };
}

export async function examples(): Promise<string[]> {
  const out = ["How much GST did we pay this quarter?", "Which invoices need review?", "Who are our top vendors?", "Show invoices above ₹50,000", "Purchases by month", "How many invoices by status?"];
  const db = await getDb();
  const [v] = await db.query("SELECT name FROM vendors ORDER BY invoice_count DESC LIMIT 1");
  if (v) out.splice(1, 0, `How much did we spend with ${v.name}?`);
  return out.slice(0, 6);
}
