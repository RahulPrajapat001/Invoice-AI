/**
 * The "shape" of an invoice. The same definition is:
 *  1. sent to the AI as the JSON schema it must answer in,
 *  2. used (via zod) to check the AI's answer: wrong shape -> error -> retry,
 *  3. used by the API.
 */
import { z } from "zod";

export const LineItem = z.object({
  description: z.string(),
  hsn_code: z.string().nullish().transform((v) => (v == null || v.trim() === "" ? null : v)),
  qty: z.coerce.number(),
  rate: z.coerce.number(),
  amount: z.coerce.number(),
});
export type LineItem = z.infer<typeof LineItem>;

/** AIs sometimes answer "" or "null" for missing text; treat both as null. */
const optText = z.string().nullish().transform((v) => (v == null || v.trim() === "" || v.trim().toLowerCase() === "null" ? null : v));

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "invoice_date must be YYYY-MM-DD");

export const ExtractedInvoice = z.object({
  vendor_name: z.string(),
  vendor_gstin: optText,
  buyer_name: optText,
  buyer_gstin: optText,
  invoice_number: z.string(),
  invoice_date: isoDate,
  items: z.array(LineItem),
  subtotal: z.coerce.number(),
  cgst: z.coerce.number().default(0),
  sgst: z.coerce.number().default(0),
  igst: z.coerce.number().default(0),
  total: z.coerce.number(),
});
export type ExtractedInvoice = z.infer<typeof ExtractedInvoice>;

/** Plain JSON Schema for the AI providers. Kept simple (no null types) so Gemini, Claude and OpenAI all accept it. */
export const INVOICE_JSON_SCHEMA = {
  type: "object",
  properties: {
    vendor_name: { type: "string", description: "Seller / supplier business name" },
    vendor_gstin: { type: "string", description: "Seller's 15-character GSTIN, empty string if not printed" },
    buyer_name: { type: "string", description: "Buyer / bill-to business name, empty string if not printed" },
    buyer_gstin: { type: "string", description: "Buyer's 15-character GSTIN, empty string if not printed" },
    invoice_number: { type: "string", description: "Invoice number exactly as printed" },
    invoice_date: { type: "string", description: "Invoice date as YYYY-MM-DD" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          hsn_code: { type: "string", description: "HSN or SAC code, empty string if not printed" },
          qty: { type: "number" },
          rate: { type: "number", description: "Price per unit before tax" },
          amount: { type: "number", description: "Line amount before tax" },
        },
        required: ["description", "qty", "rate", "amount"],
      },
    },
    subtotal: { type: "number", description: "Taxable value: total before GST" },
    cgst: { type: "number", description: "Total CGST, 0 if absent" },
    sgst: { type: "number", description: "Total SGST/UTGST, 0 if absent" },
    igst: { type: "number", description: "Total IGST, 0 if absent" },
    total: { type: "number", description: "Grand total payable" },
  },
  required: ["vendor_name", "invoice_number", "invoice_date", "items", "subtotal", "cgst", "sgst", "igst", "total"],
} as const;

export const InvoiceUpdate = z.object({
  vendor_name: z.string().optional(),
  vendor_gstin: z.string().nullable().optional(),
  buyer_name: z.string().nullable().optional(),
  buyer_gstin: z.string().nullable().optional(),
  invoice_number: z.string().optional(),
  invoice_date: isoDate.nullable().optional(),
  subtotal: z.coerce.number().optional(),
  cgst: z.coerce.number().optional(),
  sgst: z.coerce.number().optional(),
  igst: z.coerce.number().optional(),
  total: z.coerce.number().optional(),
  items: z.array(LineItem).optional(),
});
export type InvoiceUpdate = z.infer<typeof InvoiceUpdate>;
