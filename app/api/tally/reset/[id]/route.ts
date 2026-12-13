import { getDb } from "@/server/db";
import { NotFound } from "@/server/services/invoices";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Allow an invoice to be exported to Tally again. */
export const POST = route(async (_req, ctx) => {
  const rows = await (await getDb()).query("UPDATE invoices SET tally_exported_at = NULL WHERE id = $1 RETURNING id", [idParam(ctx)]);
  if (!rows.length) throw new NotFound("Invoice not found");
  return json({ ok: true });
});
