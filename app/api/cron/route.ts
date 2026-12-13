import { config } from "@/server/config";
import { pollInbox, sendSummary } from "@/server/services/email";
import { processPending } from "@/server/services/invoices";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const maxDuration = 60;

/**
 * Scheduled job (see vercel.json "crons"). Vercel calls it with "Authorization: Bearer <CRON_SECRET>".
 * 1) checks email (if enabled)  2) processes queued invoices  3) sends the daily summary (if enabled).
 */
export const GET = route(async (req) => {
  const c = config();
  if (c.cronSecret && req.headers.get("authorization") !== `Bearer ${c.cronSecret}`) return json({ detail: "Unauthorized" }, 401);
  const report: Record<string, unknown> = {};
  if (c.emailEnabled) report.email = await pollInbox().catch((e) => ({ error: String(e?.message ?? e) }));
  report.processing = await processPending({ limit: 10, budgetMs: 40_000 });
  if (c.summaryEnabled) report.summary = await sendSummary().then(() => "sent").catch((e) => ({ error: String(e?.message ?? e) }));
  return json(report);
});
