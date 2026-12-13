import { getDb } from "@/server/db";
import { NotFound } from "@/server/services/invoices";
import { idParam, json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (_req, ctx) => {
  const db = await getDb();
  const [run] = await db.query("SELECT * FROM recon_runs WHERE id = $1", [idParam(ctx)]);
  if (!run) throw new NotFound("Reconciliation not found");
  return json(run);
});
