import { getDb } from "@/server/db";
import { NotFound } from "@/server/services/invoices";
import { buildXml, getSettings, pendingInvoices, pushToTally } from "@/server/services/tally";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 30;

export const POST = route(async (req) => {
  const body = await req.json().catch(() => ({}));
  const invoices = await pendingInvoices(Boolean(body?.include_exported));
  if (!invoices.length) throw new NotFound("No approved invoices waiting for Tally export");
  const s = await getSettings();
  let result;
  try {
    result = await pushToTally(s.tally_url, await buildXml(invoices));
  } catch (e: any) {
    return json({ detail: e.message }, 502);
  }
  const ok = result.errors === 0 && result.exceptions === 0 && result.created + result.altered > 0;
  if (ok) await (await getDb()).query("UPDATE invoices SET tally_exported_at = now() WHERE id = ANY($1)", [invoices.map((i) => i.id)]);
  return json({ ...result, sent: invoices.length, marked_exported: ok });
});
