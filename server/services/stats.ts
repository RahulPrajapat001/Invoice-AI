/** Numbers for the dashboard and the daily summary. */
import { getDb } from "../db";
import { addDays, todayIso } from "./format";

export async function computeStats() {
  const db = await getDb();
  const today = todayIso();
  const byStatusRows = await db.query("SELECT status, COUNT(*) AS n FROM invoices GROUP BY status");
  const by_status: Record<string, number> = Object.fromEntries(byStatusRows.map((r) => [r.status, r.n]));
  const total = Object.values(by_status).reduce((a, b) => a + b, 0);
  const [{ n: todayCount }] = await db.query("SELECT COUNT(*) AS n FROM invoices WHERE created_at >= $1::date", [today]);
  const [money] = await db.query(
    "SELECT COALESCE(SUM(total),0) AS amount, COALESCE(SUM(cgst+sgst+igst),0) AS gst FROM invoices WHERE status = 'approved'");
  const top = await db.query(
    `SELECT vendor_name AS name, COUNT(*) AS count, COALESCE(SUM(total),0) AS amount FROM invoices
     WHERE status = 'approved' AND vendor_name IS NOT NULL GROUP BY vendor_name ORDER BY SUM(total) DESC LIMIT 5`);
  const start = addDays(today, -6);
  const perDay = await db.query(
    "SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS d, COUNT(*) AS n FROM invoices WHERE created_at >= $1::date GROUP BY d", [start]);
  const map = Object.fromEntries(perDay.map((r) => [r.d, r.n]));
  const last_7_days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    return { date: d, count: map[d] ?? 0 };
  });
  return {
    total, today: todayCount, by_status,
    amount_approved: Math.round(money.amount * 100) / 100,
    gst_approved: Math.round(money.gst * 100) / 100,
    top_vendors: top.map((t) => ({ name: t.name, count: t.count, amount: Math.round(t.amount * 100) / 100 })),
    last_7_days,
  };
}
