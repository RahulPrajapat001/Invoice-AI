import { setStatus } from "@/server/services/invoices";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Send it through the AI again (e.g. after adding a GEMINI_API_KEY). */
export const POST = route(async (_req, ctx) => json(await setStatus(idParam(ctx), "reprocess")));
