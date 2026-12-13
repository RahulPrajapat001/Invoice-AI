import { getFile, getInvoice } from "@/server/services/invoices";
import { locateFields } from "@/server/services/locate";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Where each extracted value sits on the page, as fractions of the page size. */
export const GET = route(async (_req, ctx) => {
  const id = idParam(ctx);
  const inv = await getInvoice(id);
  if (!inv.invoice_date) return json({ available: false, reason: "Not read yet.", fields: {}, items: [] });
  const { data } = await getFile(id);
  return json(await locateFields(inv as any, data));
});
