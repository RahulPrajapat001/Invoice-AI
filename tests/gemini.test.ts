/**
 * Gemini support, tested against a fake Gemini server (GEMINI_BASE_URL points the official SDK at it).
 * Checks the request we send (JSON schema, system prompt, PDF for scans) and how we handle the answer,
 * including the free tier's "429 rate limit" reply.
 */
import http from "http";
import path from "path";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { call, fileForm, fresh, getInv, SAMPLES } from "./helpers";
import { processPending } from "@/server/services/invoices";
import * as Upload from "@/app/api/invoices/upload/route";
import * as Health from "@/app/api/health/route";
import * as Ask from "@/app/api/ask/route";

const ANSWER = {
  vendor_name: "Shree Balaji Distributors", vendor_gstin: "", buyer_name: "Prajapat Traders", buyer_gstin: "",
  invoice_number: "SBD/2026/1187", invoice_date: "2026-12-03",
  items: [{ description: "Toor Dal", hsn_code: "0713", qty: 10, rate: 100, amount: 1000 }],
  subtotal: 1000, cgst: 25, sgst: 25, igst: 0, total: 1050,
};

let server: http.Server;
let requests: { url: string; headers: http.IncomingHttpHeaders; body: any }[] = [];
let mode: "ok" | "429" = "ok";
let nextAnswer: unknown = ANSWER;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      requests.push({ url: req.url!, headers: req.headers, body: JSON.parse(raw || "{}") });
      res.setHeader("Content-Type", "application/json");
      if (mode === "429") {
        res.statusCode = 429;
        res.end(JSON.stringify({ error: { code: 429, message: "Resource has been exhausted (e.g. check quota).", status: "RESOURCE_EXHAUSTED" } }));
        return;
      }
      res.end(JSON.stringify({
        candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(nextAnswer) }] }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10, totalTokenCount: 20 },
      }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.LLM_PROVIDER = "";
  process.env.GEMINI_API_KEY = "test-key";
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(() => {
  server.close();
  process.env.LLM_PROVIDER = "demo";
  process.env.GEMINI_API_KEY = "";
  delete process.env.GEMINI_BASE_URL;
});
beforeEach(async () => {
  requests = [];
  mode = "ok";
  nextAnswer = ANSWER;
  await fresh();
});

it("picks Gemini automatically when GEMINI_API_KEY is set", async () => {
  const h = (await call(Health.GET)).body;
  expect(h.provider).toBe("gemini");
  expect(h.model).toBe("gemini-3.8-flash");
});

it("reads a digital invoice: text + JSON schema in, parsed invoice out", async () => {
  const up = await call(Upload.POST, { form: fileForm("files", path.join(SAMPLES, "01_clean_same_state.pdf")) });
  await processPending();
  const inv = await getInv(up.body[0].id);
  expect(inv.extraction_method).toBe("text");
  expect(inv.vendor_name).toBe("Shree Balaji Distributors");
  expect(inv.total).toBe(1050);
  expect(inv.items[0].description).toBe("Toor Dal");
  // Empty strings from Gemini become "missing" -> the rules flag the missing vendor GSTIN
  expect(inv.vendor_gstin).toBeNull();
  expect(inv.issues).toContain("Vendor GSTIN is missing");

  const r = requests[0];
  expect(r.url).toContain("/models/gemini-3.8-flash:generateContent");
  expect(r.headers["x-goog-api-key"]).toBe("test-key");
  expect(r.body.generationConfig.responseMimeType).toBe("application/json");
  expect(r.body.generationConfig.responseJsonSchema.properties.items).toBeTruthy();
  expect(r.body.systemInstruction.parts[0].text).toContain("Indian businesses");
  expect(r.body.contents[0].parts[0].text).toContain("Extract this invoice");
  expect(r.body.contents[0].parts[0].text).toContain("Shree Balaji");
});

it("sends scanned invoices as a PDF (inlineData)", async () => {
  const up = await call(Upload.POST, { form: fileForm("files", path.join(SAMPLES, "06_scanned_copy.pdf")) });
  await processPending();
  expect((await getInv(up.body[0].id)).extraction_method).toBe("vision");
  const part = requests[0].body.contents[0].parts[0];
  expect(part.inlineData.mimeType).toBe("application/pdf");
  expect(Buffer.from(part.inlineData.data, "base64").subarray(0, 4).toString()).toBe("%PDF");
});

it("retries once when the answer doesn't match the schema, then fails clearly", async () => {
  nextAnswer = { vendor_name: "X" };
  const up = await call(Upload.POST, { form: fileForm("files", path.join(SAMPLES, "01_clean_same_state.pdf")) });
  await processPending();
  const inv = await getInv(up.body[0].id);
  expect(requests.length).toBe(2);
  expect(requests[1].body.contents[0].parts.at(-1).text).toContain("did not match the schema");
  expect(inv.status).toBe("failed");
  expect(inv.error).toContain("did not match the invoice format");
});

it("free-tier rate limit (429): keeps the invoice queued, doesn't use up attempts, tells the browser to wait", async () => {
  mode = "429";
  const up = await call(Upload.POST, { form: fileForm("files", path.join(SAMPLES, "01_clean_same_state.pdf")) });
  const r = await processPending();
  expect(r.retry_after_ms).toBeGreaterThan(0);
  expect(r.processed[0].rate_limited).toBe(true);
  let inv = await getInv(up.body[0].id);
  expect(inv.status).toBe("queued");
  expect(inv.attempts).toBe(0);
  expect(inv.error).toContain("Gemini rate limit");

  mode = "ok";
  await processPending();
  inv = await getInv(up.body[0].id);
  expect(inv.status).not.toBe("queued");
  expect(inv.vendor_name).toBe("Shree Balaji Distributors");
});

it("Ask your books: Gemini writes the SQL, Bahi runs it read-only and Gemini explains", async () => {
  const up = await call(Upload.POST, { form: fileForm("files", path.join(SAMPLES, "01_clean_same_state.pdf")) });
  await processPending();
  requests = [];
  nextAnswer = { sql: "SELECT COUNT(*) AS n FROM invoices", chart: "none", answer: "You have 1 invoice." };
  const r = await call(Ask.POST, { json: { question: "how many invoices?" } });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  expect(r.body.rows.length).toBe(1);
  expect(r.body.sql).toContain("COUNT(*)");

  nextAnswer = { sql: "DELETE FROM invoices", chart: "none", answer: "" };
  const bad = await call(Ask.POST, { json: { question: "delete everything" } });
  expect(bad.status).toBe(400);
  expect((await getInv(up.body[0].id)).id).toBe(up.body[0].id); // still there
});
