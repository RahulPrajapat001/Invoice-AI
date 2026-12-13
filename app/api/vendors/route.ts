import { getDb } from "@/server/db";
import { vendorProfile } from "@/server/services/vendorMemory";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Known vendors with what Bahi has learned about them (vendor memory). */
export const GET = route(async () => {
  const db = await getDb();
  const rows = await db.query("SELECT * FROM vendors ORDER BY invoice_count DESC, id");
  return json(await Promise.all(rows.map((v) => vendorProfile(db, v))));
});
