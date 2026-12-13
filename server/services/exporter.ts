/** Export invoices to Excel: two sheets, "Invoices" and "Line items", Indian number format. */
import ExcelJS from "exceljs";
import { getDb } from "../db";

const MONEY = "#,##,##0.00";

function styleSheet(ws: ExcelJS.Worksheet, moneyCols: number[]) {
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF3651D4" } };
  });
  moneyCols.forEach((i) => { ws.getColumn(i).numFmt = MONEY; });
  ws.columns.forEach((col) => {
    let w = 10;
    col.eachCell?.({ includeEmpty: false }, (c) => { w = Math.max(w, String(c.value ?? "").length + 2); });
    col.width = Math.min(w, 45);
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

export async function exportXlsx(status = "approved", from?: string | null, to?: string | null): Promise<Buffer> {
  const db = await getDb();
  const where: string[] = [];
  const params: unknown[] = [];
  if (status !== "all") { params.push(status); where.push(`status = $${params.length}`); }
  if (from) { params.push(from); where.push(`invoice_date >= $${params.length}`); }
  if (to) { params.push(to); where.push(`invoice_date <= $${params.length}`); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const invoices = await db.query(`SELECT * FROM invoices ${w} ORDER BY invoice_date, id`, params);
  const items = invoices.length
    ? await db.query("SELECT * FROM invoice_items WHERE invoice_id = ANY($1) ORDER BY invoice_id, id", [invoices.map((i) => i.id)])
    : [];

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Invoices");
  ws.addRow(["ID", "Status", "Invoice date", "Invoice no", "Vendor", "Vendor GSTIN", "Buyer GSTIN", "Subtotal", "CGST", "SGST", "IGST", "Total"]);
  for (const i of invoices) {
    ws.addRow([i.id, i.status, i.invoice_date ? new Date(i.invoice_date + "T00:00:00Z") : null, i.invoice_number, i.vendor_name,
      i.vendor_gstin, i.buyer_gstin, i.subtotal, i.cgst, i.sgst, i.igst, i.total]);
  }
  ws.getColumn(3).numFmt = "dd-mm-yyyy";
  styleSheet(ws, [8, 9, 10, 11, 12]);

  const li = wb.addWorksheet("Line items");
  li.addRow(["Invoice ID", "Invoice no", "Description", "HSN", "Qty", "Rate", "Amount"]);
  const numberOf = new Map(invoices.map((i) => [i.id, i.invoice_number]));
  for (const it of items) li.addRow([it.invoice_id, numberOf.get(it.invoice_id), it.description, it.hsn_code, it.qty, it.rate, it.amount]);
  styleSheet(li, [6, 7]);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
