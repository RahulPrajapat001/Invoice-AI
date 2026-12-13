import { getDb } from "@/server/db";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async () => {
  const db = await getDb();
  return json(await db.query("SELECT id, filename, period, summary, created_at FROM recon_runs ORDER BY id DESC LIMIT 20"));
});
