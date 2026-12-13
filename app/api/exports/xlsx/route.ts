import { exportXlsx } from "@/server/services/exporter";
import { route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const u = new URL(req.url);
  const status = u.searchParams.get("status") ?? "approved";
  const data = await exportXlsx(status, u.searchParams.get("date_from"), u.searchParams.get("date_to"));
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="invoices_${status}_${new Date().toISOString().slice(0, 10)}.xlsx"`,
    },
  });
});
