import { getSettings, partyLedger, pendingInvoices, voucherLines } from "@/server/services/tally";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const include = new URL(req.url).searchParams.get("include_exported") === "true";
  const s = await getSettings();
  const invoices = await pendingInvoices(include);
  const out = [];
  for (const inv of invoices) {
    const party = await partyLedger(inv);
    out.push({
      id: inv.id, invoice_number: inv.invoice_number, invoice_date: inv.invoice_date, vendor_name: inv.vendor_name,
      party_ledger: party, total: inv.total, exported_at: inv.tally_exported_at,
      lines: voucherLines(inv, s, party).map(([ledger, amount, debit]) => ({ ledger, amount, side: debit ? "Dr" : "Cr" })),
    });
  }
  return json({ count: out.length, invoices: out });
});
