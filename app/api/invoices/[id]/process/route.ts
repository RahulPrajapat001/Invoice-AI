import { processInvoice } from "@/server/services/invoices";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 60;

/** Process one queued invoice now (read with AI, validate, save). */
export const POST = route(async (_req, ctx) => json(await processInvoice(idParam(ctx))));
