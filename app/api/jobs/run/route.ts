import { processPending } from "@/server/services/invoices";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 60;

/**
 * The "worker", serverless-style: process queued invoices one after another for up to ~45 s,
 * then reply with how many are left. The inbox page calls this while anything is queued.
 */
export const POST = route(async () => json(await processPending({ limit: 5, budgetMs: 45_000 })));
