import { describe, expect, it } from "vitest";
import { check, checksumChar } from "@/server/services/gstin";
import { validate } from "@/server/services/validator";
import type { ExtractedInvoice } from "@/server/schemas";

const TODAY = "2026-12-10";
const g = (first14: string) => first14 + checksumChar(first14);

function make(over: Partial<ExtractedInvoice> = {}): ExtractedInvoice {
  return {
    vendor_name: "Shree Balaji", vendor_gstin: g("29AAKFS4821M1Z"), buyer_name: "Prajapat Traders", buyer_gstin: g("29AYPPP1234Q1Z"),
    invoice_number: "A-1", invoice_date: "2026-12-02",
    items: [{ description: "Rice", hsn_code: null, qty: 10, rate: 100, amount: 1000 }],
    subtotal: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, ...over,
  } as ExtractedInvoice;
}

describe("validator", () => {
  it("clean invoice has no issues", () => expect(validate(make(), TODAY)).toEqual([]));
  it("line math error", () => {
    const issues = validate(make({ items: [{ description: "Rice", hsn_code: null, qty: 10, rate: 100, amount: 1100 }], subtotal: 1100, cgst: 99, sgst: 99, total: 1298 }), TODAY);
    expect(issues.some((i) => i.includes("Line 1"))).toBe(true);
  });
  it("items don't add up", () => expect(validate(make({ subtotal: 1200, cgst: 108, sgst: 108, total: 1416 }), TODAY).some((i) => i.includes("Items add up"))).toBe(true));
  it("total mismatch", () => expect(validate(make({ total: 1500 }), TODAY).some((i) => i.includes("but total is"))).toBe(true));
  it("IGST and CGST together", () => expect(validate(make({ igst: 180, total: 1360 }), TODAY).some((i) => i.includes("Both IGST"))).toBe(true));
  it("cross-state needs IGST", () => expect(validate(make({ vendor_gstin: g("27AABCW7350R1Z") }), TODAY).some((i) => i.includes("different states"))).toBe(true));
  it("GSTIN checksum", () => {
    const good = g("29AAKFS4821M1Z");
    expect(check(good)).toBeNull();
    expect(check(good.slice(0, -1) + (good.at(-1) !== "A" ? "A" : "B"))).toContain("checksum");
  });
  it("future date", () => expect(validate(make({ invoice_date: "2027-06-01" }), TODAY).some((i) => i.includes("future"))).toBe(true));
});
