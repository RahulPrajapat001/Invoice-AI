import { readFileSync } from "fs";
import path from "path";
import { beforeEach, expect, it } from "vitest";
import { call, fileForm, fresh, getInv, patchInv, SAMPLES } from "./helpers";
import { processPending } from "@/server/services/invoices";
import * as Upload from "@/app/api/invoices/upload/route";
import * as Jobs from "@/app/api/jobs/run/route";
import * as Stats from "@/app/api/stats/route";
import * as Xlsx from "@/app/api/exports/xlsx/route";
import * as File from "@/app/api/invoices/[id]/file/route";
import * as Health from "@/app/api/health/route";
import * as Approve from "@/app/api/invoices/[id]/approve/route";
import * as Del from "@/app/api/invoices/[id]/route";

const EXPECTED: Record<string, string> = {
  "01_clean_same_state.pdf": "approved",
  "02_clean_inter_state.pdf": "approved",
  "03_items_dont_add_up.pdf": "needs_review",
  "04_wrong_gst_type.pdf": "needs_review",
  "05_bad_gstin.pdf": "needs_review",
  "06_scanned_copy.pdf": "failed", // demo mode can't read scans
};

beforeEach(fresh);

it("health reports demo mode and the in-memory database", async () => {
  const r = await call(Health.GET);
  expect(r.body.provider).toBe("demo");
  expect(r.body.database).toBe(process.env.TEST_DATABASE_URL ? "postgres" : "local");
});

it("full flow: upload -> process -> review -> fix -> duplicate -> export", async () => {
  const form = new FormData();
  for (const name of Object.keys(EXPECTED)) form.append("files", new Blob([readFileSync(path.join(SAMPLES, name))]), name);
  const up = await call(Upload.POST, { form });
  expect(up.status).toBe(200);
  expect(up.body.every((r: any) => r.status === "queued")).toBe(true);
  const ids: Record<string, number> = Object.fromEntries(up.body.map((r: any) => [r.filename, r.id]));

  // The "worker" endpoint processes the queue (5 per call), so call it until empty
  let remaining = 1, rounds = 0;
  while (remaining > 0 && rounds++ < 5) remaining = (await call(Jobs.POST, { method: "POST" })).body.remaining;
  expect(remaining).toBe(0);

  for (const [name, status] of Object.entries(EXPECTED)) {
    const inv = await getInv(ids[name]);
    expect(inv.status, `${name}: ${JSON.stringify(inv.issues)} ${inv.error}`).toBe(status);
  }
  const clean = await getInv(ids["01_clean_same_state.pdf"]);
  expect(clean.vendor_name).toBe("Shree Balaji Distributors");
  expect(clean.total).toBe(67260);
  expect(clean.items.length).toBe(3);
  expect((await getInv(ids["06_scanned_copy.pdf"])).error).toContain("GEMINI_API_KEY");

  // The original PDF is served from the database
  const pdf = await call(File.GET, { params: { id: String(clean.id) } });
  expect(pdf.status).toBe(200);
  expect(pdf.body.subarray(0, 4).toString()).toBe("%PDF");

  // A person fixes the subtotal on invoice 03 -> rules run again -> approved
  const badId = ids["03_items_dont_add_up.pdf"];
  const bad = await getInv(badId);
  const real = bad.items.reduce((a: number, i: any) => a + i.amount, 0);
  const tax = Math.round(real * 0.09 * 100) / 100;
  const fixed = await patchInv(badId, { subtotal: real, cgst: tax, sgst: tax, total: real + 2 * tax });
  expect(fixed.body.status, JSON.stringify(fixed.body.issues)).toBe("approved");

  // Same file again -> flagged as duplicate
  const again = await call(Upload.POST, { form: fileForm("files", path.join(SAMPLES, "01_clean_same_state.pdf"), "again.pdf") });
  expect(again.body[0].duplicate_file_of).toBe(ids["01_clean_same_state.pdf"]);
  await processPending();
  const dup = await getInv(again.body[0].id);
  expect(dup.status).toBe("needs_review");
  expect(dup.duplicate_of).toBe(ids["01_clean_same_state.pdf"]);

  // Approve / delete
  expect((await call(Approve.POST, { method: "POST", params: { id: String(ids["05_bad_gstin.pdf"]) } })).body.status).toBe("approved");
  expect((await call(Del.DELETE, { method: "DELETE", params: { id: String(again.body[0].id) } })).status).toBeLessThan(300);

  const stats = await call(Stats.GET);
  expect(stats.body.by_status.approved).toBe(4);

  const x = await call(Xlsx.GET, { url: "/api/exports/xlsx?status=approved" });
  expect(x.status).toBe(200);
  expect(x.body.subarray(0, 2).toString()).toBe("PK");

  // Not a PDF -> 400
  const junk = new FormData();
  junk.append("files", new Blob([Buffer.from("hello")]), "x.pdf");
  expect((await call(Upload.POST, { form: junk })).status).toBe(400);
});
