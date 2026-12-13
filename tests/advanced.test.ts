/** The 5 advanced features: highlight boxes, vendor memory, GSTR-2B, Tally, Ask your books. */
import { readdirSync } from "fs";
import http from "http";
import path from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { call, FIXTURES, fileForm, fresh, getInv, patchInv, SAMPLES, TEST_INVOICES, upload } from "./helpers";
import { getDb } from "@/server/db";
import { locateFields } from "@/server/services/locate";
import { hintsForText } from "@/server/services/vendorMemory";
import { AskError, runReadonly, validateSql } from "@/server/services/ask";
import * as Boxes from "@/app/api/invoices/[id]/boxes/route";
import * as Vendors from "@/app/api/vendors/route";
import * as Vendor from "@/app/api/vendors/[id]/route";
import * as Recon from "@/app/api/recon/gstr2b/route";
import * as Runs from "@/app/api/recon/runs/route";
import * as Run from "@/app/api/recon/runs/[id]/route";
import * as RunXlsx from "@/app/api/recon/runs/[id]/xlsx/route";
import * as TPreview from "@/app/api/tally/preview/route";
import * as TSettings from "@/app/api/tally/settings/route";
import * as TXml from "@/app/api/tally/xml/route";
import * as TPush from "@/app/api/tally/push/route";
import * as TReset from "@/app/api/tally/reset/[id]/route";
import * as Approve from "@/app/api/invoices/[id]/approve/route";
import * as Ask from "@/app/api/ask/route";
import * as AskEx from "@/app/api/ask/examples/route";

beforeEach(fresh);
const id = (n: number) => ({ id: String(n) });

async function loadBooks() {
  const s = readdirSync(SAMPLES).filter((f) => /^0[1-5]/.test(f)).sort().map((f) => path.join(SAMPLES, f));
  const t = readdirSync(TEST_INVOICES).filter((f) => /^T[1-4].*\.pdf$/.test(f)).sort().map((f) => path.join(TEST_INVOICES, f));
  const all = [...s, ...t];
  const ids = await upload(...all);
  return Object.fromEntries(all.map((p, i) => [path.basename(p), ids[i]]));
}

describe("1. highlight boxes", () => {
  it("finds every field on the page, top to bottom, and follows human edits", async () => {
    const [i] = await upload(path.join(SAMPLES, "01_clean_same_state.pdf"));
    const b = (await call(Boxes.GET, { params: id(i) })).body;
    expect(b.available).toBe(true);
    for (const k of ["vendor_name", "vendor_gstin", "invoice_number", "invoice_date", "subtotal", "cgst", "sgst", "total"]) {
      expect(b.fields[k], k).toBeTruthy();
      expect(b.fields[k].x).toBeGreaterThanOrEqual(0);
      expect(b.fields[k].y).toBeLessThan(1);
      expect(b.fields[k].page).toBe(1);
    }
    const f = b.fields;
    expect(f.subtotal.y < f.cgst.y && f.cgst.y < f.sgst.y && f.sgst.y < f.total.y).toBe(true);
    expect(b.items.every((it: any) => it.amount && it.description)).toBe(true);

    const [j] = await upload(path.join(SAMPLES, "03_items_dont_add_up.pdf"));
    expect((await call(Boxes.GET, { params: id(j) })).body.fields.subtotal).toBeTruthy();
    await patchInv(j, { subtotal: 11375 });
    expect((await call(Boxes.GET, { params: id(j) })).body.fields.subtotal).toBeUndefined();
  });

  it("is not available for scans", async () => {
    const [i] = await upload(path.join(SAMPLES, "01_clean_same_state.pdf"));
    const inv = await getInv(i);
    const { readFileSync } = await import("fs");
    expect((await locateFields({ ...inv, extraction_method: "vision" }, readFileSync(path.join(SAMPLES, "01_clean_same_state.pdf")))).available).toBe(false);
  });
});

describe("2. vendor memory", () => {
  it("learns from corrections and applies them next time", async () => {
    const [t1] = await upload(path.join(TEST_INVOICES, "T1_clean_many_items.pdf"));
    expect((await getInv(t1)).status).toBe("approved");
    await patchInv(t1, { vendor_name: "Malnad Spices and Dry Fruits LLP" });
    const vendors = (await call(Vendors.GET)).body;
    const malnad = vendors.find((v: any) => v.gstin.startsWith("29AAMFM"));
    expect(malnad.name).toBe("Malnad Spices and Dry Fruits LLP");
    expect(malnad.corrections_count).toBe(1);
    expect(malnad.recent_corrections[0].wrong).toBe("Malnad Spices & Dry Fruits");

    const [t5] = await upload(path.join(TEST_INVOICES, "T5_duplicate_of_T1.pdf"));
    const inv = await getInv(t5);
    expect(inv.vendor_name).toBe("Malnad Spices and Dry Fruits LLP");
    expect(inv.notes[0]).toContain("standardised");

    const hints = await hintsForText(await getDb(), `Seller GSTIN: ${malnad.gstin}`);
    expect(hints).toContain("Malnad Spices and Dry Fruits LLP");
    expect(hints).toContain("was read as");

    const r = await call(Vendor.PATCH, { method: "PATCH", params: id(malnad.id), json: { tally_ledger: "Malnad Spices (Creditor)" } });
    expect(r.body.tally_ledger).toBe("Malnad Spices (Creditor)");
  });

  it("flags an unusual GST rate and an unusually large amount", async () => {
    const ids = await upload(...[0, 1, 2].map((i) => path.join(FIXTURES, `h${i}.pdf`)));
    for (const i of ids) expect((await getInv(i)).status).toBe("approved");
    const [odd] = await upload(path.join(FIXTURES, "h_rate.pdf"));
    const inv = await getInv(odd);
    expect(inv.status).toBe("needs_review");
    expect(inv.issues.some((i: string) => i.includes("usually charges about 5% GST; this invoice is 18%"))).toBe(true);
    const [big] = await upload(path.join(FIXTURES, "h_big.pdf"));
    expect((await getInv(big)).issues.some((i: string) => i.includes("Unusually large"))).toBe(true);
  });
});

describe("3. GSTR-2B reconciliation", () => {
  for (const ext of ["json", "xlsx"]) {
    it(`matches the ${ext} file against the books`, async () => {
      const ids = await loadBooks();
      const r = await call(Recon.POST, { form: fileForm("file", path.join(TEST_INVOICES, `sample_gstr2b_dec2026.${ext}`)) });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const run = r.body;
      expect(run.period).toBe("2026-12");
      const s = run.summary;
      expect([s.matched, s.mismatch, s.missing_in_2b, s.missing_in_books]).toEqual([4, 3, 2, 1]);
      expect(s.itc_at_risk).toBeGreaterThan(0);
      const byInv = Object.fromEntries(run.rows.filter((x: any) => x.invoice_id).map((x: any) => [x.invoice_id, x]));
      expect(byInv[ids["02_clean_inter_state.pdf"]].status).toBe("matched");
      expect(byInv[ids["T2_clean_gujarat.pdf"]].note).toBeTruthy();
      expect(byInv[ids["04_wrong_gst_type.pdf"]].status).toBe("missing_in_2b");
      expect(byInv[ids["03_items_dont_add_up.pdf"]].diffs[0]).toContain("Taxable value");

      expect((await call(RunXlsx.GET, { params: id(run.id) })).body.subarray(0, 2).toString()).toBe("PK");
      expect((await call(Runs.GET)).body[0].id).toBe(run.id);
      expect((await call(Run.GET, { params: id(run.id) })).body.summary).toEqual(s);
    });
  }

  it("rejects bad files", async () => {
    const bad = async (name: string, content: string) => {
      const f = new FormData();
      f.append("file", new Blob([Buffer.from(content)]), name);
      return (await call(Recon.POST, { form: f })).status;
    };
    expect(await bad("x.json", "not json")).toBe(400);
    expect(await bad("x.json", '{"data": {}}')).toBe(400);
    expect(await bad("x.pdf", "%PDF-1.4")).toBe(400);
  });
});

describe("4. Tally", () => {
  it("exports balanced vouchers and pushes to a (fake) Tally", async () => {
    const ids = await loadBooks();
    await call(Approve.POST, { method: "POST", params: id(ids["T4_total_mismatch.pdf"]) });
    expect((await call(TPreview.GET, { url: "/api/tally/preview" })).body.count).toBe(5);

    await call(TSettings.PUT, { method: "PUT", json: { company_name: "Prajapat Traders", purchase_ledger: "Purchase @ GST" } });
    expect((await call(TSettings.GET)).body.purchase_ledger).toBe("Purchase @ GST");

    const xml = (await call(TXml.GET, { url: "/api/tally/xml" })).body.toString();
    expect(xml).toContain("<SVCURRENTCOMPANY>Prajapat Traders</SVCURRENTCOMPANY>");
    const vouchers = xml.split("<VOUCHER ").slice(1);
    expect(vouchers.length).toBe(5);
    for (const v of vouchers) {
      // Ledger-entry amounts only (bill allocations repeat the party amount inside its entry)
      const amounts = v.split("<ALLLEDGERENTRIES.LIST>").slice(1)
        .map((e: string) => Number(e.replace(/<BILLALLOCATIONS\.LIST>[\s\S]*?<\/BILLALLOCATIONS\.LIST>/g, "").match(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/)![1]));
      expect(Math.abs(amounts.reduce((a: number, b: number) => a + b, 0))).toBeLessThan(0.01);
    }
    const t4 = vouchers.find((v: string) => v.includes("<VOUCHERNUMBER>MSC/0926</VOUCHERNUMBER>"))!;
    expect(t4).toContain("<LEDGERNAME>Round Off</LEDGERNAME>");
    expect(t4).toContain("<LEDGERNAME>Purchase @ GST</LEDGERNAME>");
    expect(xml.split("<LEDGER ").length - 1).toBe(5);

    // Fake Tally server
    let received = "";
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        received = body;
        res.writeHead(200, { "Content-Type": "text/xml" });
        res.end("<ENVELOPE><HEADER><VERSION>1</VERSION><STATUS>1</STATUS></HEADER><BODY><DATA><IMPORTRESULT><CREATED>3</CREATED><ALTERED>0</ALTERED><DELETED>0</DELETED><ERRORS>0</ERRORS><EXCEPTIONS>0</EXCEPTIONS></IMPORTRESULT></DATA></BODY></ENVELOPE>");
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as any).port;
    await call(TSettings.PUT, { method: "PUT", json: { tally_url: `http://127.0.0.1:${port}` } });
    const res = (await call(TPush.POST, { json: {} })).body;
    server.close();
    expect(res.created).toBe(3);
    expect(res.marked_exported).toBe(true);
    expect(res.sent).toBe(5);
    expect(received).toContain("<VOUCHER");
    expect((await call(TPreview.GET, { url: "/api/tally/preview" })).body.count).toBe(0);
    expect((await call(TPreview.GET, { url: "/api/tally/preview?include_exported=true" })).body.count).toBe(5);
    expect((await call(TXml.GET, { url: "/api/tally/xml" })).status).toBe(404);

    // Tally not reachable -> clear error, nothing marked
    await call(TReset.POST, { method: "POST", params: id(ids["01_clean_same_state.pdf"]) });
    await call(TSettings.PUT, { method: "PUT", json: { tally_url: "http://127.0.0.1:9" } });
    const r = await call(TPush.POST, { json: {} });
    expect(r.status).toBe(502);
    expect(r.body.detail).toContain("Could not reach Tally");
    expect((await call(TPreview.GET, { url: "/api/tally/preview" })).body.count).toBe(1);
  });
});

describe("5. Ask your books", () => {
  const unsafe = [
    "DELETE FROM invoices",
    "SELECT * FROM invoices; DROP TABLE invoices",
    "UPDATE invoices SET total = 0",
    "SELECT * FROM pg_catalog.pg_tables",
    "SELECT * FROM invoice_files",
    "SELECT * FROM corrections",
    "SELECT * FROM settings",
    "SELECT 1 -- comment",
    "COPY invoices TO '/tmp/x'",
    "WITH x AS (SELECT 1) DELETE FROM invoices",
  ];
  for (const sql of unsafe) it(`blocks: ${sql}`, () => expect(() => validateSql(sql)).toThrow(AskError));

  it("allows normal queries, and the database itself refuses writes in read-only mode", async () => {
    await fresh();
    expect(validateSql("WITH t AS (SELECT vendor_name, total FROM invoices) SELECT * FROM t")).toBeTruthy();
    expect(validateSql("SELECT EXTRACT(year FROM invoice_date) FROM invoices")).toBeTruthy();
    const out = await runReadonly("SELECT COUNT(*) AS n FROM invoices");
    expect(out.columns).toEqual(["n"]);
    const db = await getDb();
    await expect(db.readOnly("DELETE FROM invoices")).rejects.toThrow(/read-only/);
  });

  it("answers the demo questions", async () => {
    await loadBooks();
    const cases: Record<string, [string, number]> = {
      "Which invoices need review?": ["need a look", 5],
      "Who are our top vendors?": ["biggest supplier", 4],
      "Show invoices above ₹50,000": ["above ₹50,000.00", 3],
      "How many invoices by status?": ["9 invoice(s)", 2],
      "How much did we spend with Malnad Spices?": ["GST paid ₹2,789.00", 1],
      "Total GST on approved invoices": ["Total GST", 1],
    };
    for (const [q, [text, n]] of Object.entries(cases)) {
      const r = await call(Ask.POST, { json: { question: q } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.answer, q).toContain(text);
      expect(r.body.rows.length, q).toBe(n);
      expect(r.body.sql.toLowerCase().startsWith("select") || r.body.sql.toLowerCase().startsWith("with")).toBe(true);
    }
    expect((await call(Ask.POST, { json: { question: "Purchases by month" } })).body.chart.type).toBe("line");
    expect((await call(Ask.POST, { json: { question: "tell me a joke" } })).body.answer).toContain("demo mode");
    expect((await call(Ask.POST, { json: { question: "  " } })).status).toBe(400);
    expect((await call(AskEx.GET)).body.examples.length).toBeGreaterThanOrEqual(5);
  });
});
