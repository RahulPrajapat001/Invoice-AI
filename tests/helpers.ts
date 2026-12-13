/** Test helpers: call the Next.js route handlers directly, like a browser would, with a fresh in-memory database. */
import { readFileSync } from "fs";
import path from "path";
import { resetDbForTests } from "@/server/db";
import { processPending } from "@/server/services/invoices";

export const ROOT = path.resolve(__dirname, "..");
export const SAMPLES = path.join(ROOT, "samples");
export const TEST_INVOICES = path.join(ROOT, "test_invoices");
export const FIXTURES = path.join(ROOT, "tests", "fixtures");

export const fresh = () => resetDbForTests();

type Handler = (req: Request, ctx: { params: Record<string, string> }) => Promise<Response>;

export async function call(handler: Handler, opts: { method?: string; url?: string; params?: Record<string, string>; json?: unknown; form?: FormData } = {}) {
  const init: RequestInit = { method: opts.method ?? (opts.json || opts.form ? "POST" : "GET") };
  if (opts.json !== undefined) {
    init.body = JSON.stringify(opts.json);
    init.headers = { "content-type": "application/json" };
  }
  if (opts.form) init.body = opts.form;
  const res = await handler(new Request(`http://test${opts.url ?? "/"}`, init), { params: opts.params ?? {} });
  const type = res.headers.get("content-type") ?? "";
  const body = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, body: body as any };
}

export function fileForm(field: string, filePath: string, name = path.basename(filePath)) {
  const f = new FormData();
  f.append(field, new Blob([readFileSync(filePath)]), name);
  return f;
}

/** Upload files one by one and process each (what the inbox page does). */
export async function upload(...paths: string[]): Promise<number[]> {
  const { POST } = await import("@/app/api/invoices/upload/route");
  const ids: number[] = [];
  for (const p of paths) {
    const r = await call(POST, { form: fileForm("files", p) });
    if (r.status !== 200) throw new Error(JSON.stringify(r.body));
    ids.push(r.body[0].id);
    await processPending();
  }
  return ids;
}

export async function getInv(id: number) {
  const { GET } = await import("@/app/api/invoices/[id]/route");
  return (await call(GET, { params: { id: String(id) } })).body;
}

export async function patchInv(id: number, json: unknown) {
  const { PATCH } = await import("@/app/api/invoices/[id]/route");
  return call(PATCH, { method: "PATCH", params: { id: String(id) }, json });
}
