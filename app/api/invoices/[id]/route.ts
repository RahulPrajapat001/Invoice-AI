import { deleteInvoice, getInvoice, updateInvoice } from "@/server/services/invoices";
import { InvoiceUpdate } from "@/server/schemas";
import { idParam, json, readJson, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (_req, ctx) => json(await getInvoice(idParam(ctx))));

/** A person corrects fields; every rule runs again and vendor memory learns from the change. */
export const PATCH = route(async (req, ctx) => json(await updateInvoice(idParam(ctx), InvoiceUpdate.parse(await readJson(req)))));

export const DELETE = route(async (_req, ctx) => {
  await deleteInvoice(idParam(ctx));
  return new Response(null, { status: 204 });
});
