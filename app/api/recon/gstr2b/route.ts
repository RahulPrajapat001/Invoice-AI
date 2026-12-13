import { getDb } from "@/server/db";
import { booksForPeriod, inferPeriod, parseFile, reconcile } from "@/server/services/gstr2b";
import { BadRequest } from "@/server/services/invoices";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Upload a GSTR-2B (.json from the GST portal, or .xlsx) and match it against the invoices in Bahi. */
export const POST = route(async (req) => {
  const form = await req.formData();
  const file = form.get("file");
  if (!file || typeof file === "string") throw new BadRequest("Attach the GSTR-2B file (field name: file)");
  let period = (form.get("period") as string | null) || null;
  if (period && !/^\d{4}-\d{2}$/.test(period)) throw new BadRequest("period must look like 2026-12");
  const parsed = await parseFile(file.name, new Uint8Array(await file.arrayBuffer()));
  period = period ?? inferPeriod(parsed);
  const { summary, rows } = reconcile(await booksForPeriod(period), parsed.records);
  const db = await getDb();
  const [run] = await db.query("INSERT INTO recon_runs (filename, period, summary, rows) VALUES ($1,$2,$3,$4) RETURNING *",
    [file.name, period, JSON.stringify(summary), JSON.stringify(rows)]);
  return json(run);
});
