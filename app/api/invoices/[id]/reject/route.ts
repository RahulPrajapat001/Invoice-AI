import { setStatus } from "@/server/services/invoices";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mark as rejected. */
export const POST = route(async (_req, ctx) => json(await setStatus(idParam(ctx), "reject")));
