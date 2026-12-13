import { getDb } from "@/server/db";
import { NotFound } from "@/server/services/invoices";
import { buildXml, pendingInvoices } from "@/server/services/tally";
import { route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const u = new URL(req.url);
  const invoices = await pendingInvoices(u.searchParams.get("include_exported") === "true");
  if (!invoices.length) throw new NotFound("No approved invoices waiting for Tally export");
  const xml = await buildXml(invoices);
  if (u.searchParams.get("mark_exported") === "true") {
    await (await getDb()).query("UPDATE invoices SET tally_exported_at = now() WHERE id = ANY($1)", [invoices.map((i) => i.id)]);
  }
  return new Response(xml, {
    headers: { "Content-Type": "application/xml", "Content-Disposition": `attachment; filename="tally_purchases_${new Date().toISOString().slice(0, 10)}.xml"` },
  });
});
