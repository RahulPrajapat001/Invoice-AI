import { getDb } from "@/server/db";
import { exportRunXlsx } from "@/server/services/gstr2b";
import { NotFound } from "@/server/services/invoices";
import { idParam, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (_req, ctx) => {
  const db = await getDb();
  const [run] = await db.query("SELECT * FROM recon_runs WHERE id = $1", [idParam(ctx)]);
  if (!run) throw new NotFound("Reconciliation not found");
  const data = await exportRunXlsx(run.summary, run.rows, run.period);
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="gstr2b_recon_${run.period}.xlsx"`,
    },
  });
});
