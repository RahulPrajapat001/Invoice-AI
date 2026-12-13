import { setStatus } from "@/server/services/invoices";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Human override: approve even if a rule flagged something. */
export const POST = route(async (_req, ctx) => json(await setStatus(idParam(ctx), "approve")));
