import { getDb } from "@/server/db";
import { NotFound } from "@/server/services/invoices";
import { vendorProfile } from "@/server/services/vendorMemory";
import { idParam, json, readJson, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = route(async (req, ctx) => {
  const id = idParam(ctx);
  const body = await readJson<{ name?: string; tally_ledger?: string }>(req);
  const db = await getDb();
  const [v] = await db.query("SELECT * FROM vendors WHERE id = $1", [id]);
  if (!v) throw new NotFound("Vendor not found");
  if (body.name && body.name.trim()) await db.query("UPDATE vendors SET name = $2 WHERE id = $1", [id, body.name.trim()]);
  if (body.tally_ledger !== undefined) await db.query("UPDATE vendors SET tally_ledger = $2 WHERE id = $1", [id, body.tally_ledger.trim() || null]);
  const [fresh] = await db.query("SELECT * FROM vendors WHERE id = $1", [id]);
  return json(await vendorProfile(db, fresh));
});
