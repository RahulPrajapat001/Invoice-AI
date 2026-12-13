import { getFile } from "@/server/services/invoices";
import { idParam, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The original PDF (the review screen renders it in the browser). */
export const GET = route(async (_req, ctx) => {
  const { data, filename } = await getFile(idParam(ctx));
  return new Response(Buffer.from(data), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${filename}"`, "Cache-Control": "private, max-age=3600" },
  });
});
