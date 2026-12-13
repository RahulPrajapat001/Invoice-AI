import { listInvoices } from "@/server/services/invoices";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  const u = new URL(req.url);
  return json(await listInvoices({
    status: u.searchParams.get("status"), q: u.searchParams.get("q"),
    limit: Number(u.searchParams.get("limit") ?? 50), offset: Number(u.searchParams.get("offset") ?? 0),
  }));
});
