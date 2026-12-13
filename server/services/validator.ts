/**
 * Validation rules: plain code checks the AI's work.
 * AI models are good readers but unreliable calculators, so every number is re-checked here.
 * No issues -> "approved". Any issue -> "needs_review", with the reasons shown to a person.
 */
import type { ExtractedInvoice } from "../schemas";
import { rupees, addDays, todayIso } from "./format";
import * as gst from "./gstin";

const TOLERANCE = 1.0; // rupees: allows for round-off lines on real invoices
const fmtQty = (q: number) => (Number.isInteger(q) ? String(q) : String(+q.toFixed(3)));

export function validate(inv: ExtractedInvoice, today: string = todayIso()): string[] {
  const issues: string[] = [];

  // 1. Required basics
  if (!inv.vendor_name.trim()) issues.push("Vendor name is missing");
  if (!inv.invoice_number.trim()) issues.push("Invoice number is missing");
  if (!inv.items.length) issues.push("No line items found");

  // 2. Each line: qty x rate = amount
  inv.items.forEach((item, i) => {
    const expected = item.qty * item.rate;
    if (Math.abs(expected - item.amount) > TOLERANCE) {
      issues.push(`Line ${i + 1} (${item.description.slice(0, 30)}): ${fmtQty(item.qty)} x ${rupees(item.rate)} = ${rupees(expected)}, but invoice says ${rupees(item.amount)}`);
    }
  });

  // 3. Items add up to the subtotal
  if (inv.items.length) {
    const sum = inv.items.reduce((a, i) => a + i.amount, 0);
    if (Math.abs(sum - inv.subtotal) > TOLERANCE) issues.push(`Items add up to ${rupees(sum)}, but subtotal is ${rupees(inv.subtotal)}`);
  }

  // 4. Subtotal + tax = total
  const tax = inv.cgst + inv.sgst + inv.igst;
  if (Math.abs(inv.subtotal + tax - inv.total) > TOLERANCE) {
    issues.push(`Subtotal ${rupees(inv.subtotal)} + GST ${rupees(tax)} = ${rupees(inv.subtotal + tax)}, but total is ${rupees(inv.total)}`);
  }

  // 5. GST logic: CGST+SGST (same state) or IGST (other state), never both
  if (inv.igst > 0 && (inv.cgst > 0 || inv.sgst > 0)) issues.push("Both IGST and CGST/SGST are charged; an invoice should have one or the other");
  if (Math.abs(inv.cgst - inv.sgst) > TOLERANCE) issues.push(`CGST (${rupees(inv.cgst)}) and SGST (${rupees(inv.sgst)}) should be equal`);
  if (inv.subtotal > 0 && tax / inv.subtotal > 0.41) issues.push(`GST is ${Math.round((tax / inv.subtotal) * 100)}% of subtotal, higher than any GST slab`);

  // 6. GSTIN checks
  const vendorG = gst.normalize(inv.vendor_gstin);
  const buyerG = gst.normalize(inv.buyer_gstin);
  if (!vendorG) issues.push("Vendor GSTIN is missing");
  else {
    const p = gst.check(vendorG);
    if (p) issues.push(`Vendor GSTIN ${vendorG}: ${p}`);
  }
  if (buyerG) {
    const p = gst.check(buyerG);
    if (p) issues.push(`Buyer GSTIN ${buyerG}: ${p}`);
  }

  // 7. Place of supply
  const vs = gst.stateCode(vendorG), bs = gst.stateCode(buyerG);
  if (vs && bs && tax > 0) {
    if (vs === bs && inv.igst > 0) issues.push(`Vendor and buyer are both in ${gst.STATES[vs]}, so CGST+SGST is expected, not IGST`);
    if (vs !== bs && (inv.cgst > 0 || inv.sgst > 0)) {
      issues.push(`Vendor (${gst.STATES[vs]}) and buyer (${gst.STATES[bs]}) are in different states, so IGST is expected, not CGST+SGST`);
    }
  }

  // 8. Date sanity
  if (inv.invoice_date > addDays(today, 1)) issues.push(`Invoice date ${inv.invoice_date} is in the future`);
  else if (inv.invoice_date < addDays(today, -730)) issues.push(`Invoice date ${inv.invoice_date} is more than 2 years old`);

  return issues;
}
