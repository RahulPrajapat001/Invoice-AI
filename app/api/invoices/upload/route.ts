import { config } from "@/server/config";
import { BadRequest, saveUpload } from "@/server/services/invoices";
import { isPdf } from "@/server/services/pdf";
import { json, route } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Accept one or more PDFs and save them as "queued". Replies instantly; the AI work happens
 * afterwards via /api/jobs/run (the browser calls it). Vercel limits a request body to ~4.5 MB,
 * so the browser uploads files one at a time.
 */
export const POST = route(async (req) => {
  const form = await req.formData().catch(() => { throw new BadRequest("Send the files as multipart form data (field name: files)"); });
  const files = form.getAll("files").filter((f): f is File => typeof f === "object" && "arrayBuffer" in f);
  if (!files.length) throw new BadRequest("No files received");
  const max = config().maxUploadMb;
  const out = [];
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer());
    if (data.length > max * 1024 * 1024) throw new BadRequest(`${f.name} is larger than ${max} MB`);
    if (!isPdf(data)) throw new BadRequest(`${f.name} is not a PDF`);
    out.push(await saveUpload(data, f.name));
  }
  return json(out);
});
