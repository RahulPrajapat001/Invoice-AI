/**
 * AI extraction: invoice text (digital PDF) or the PDF itself (scan) -> ExtractedInvoice.
 * If the model's JSON doesn't fit the schema, we tell it the error and retry once.
 * Demo mode needs no AI: simple rules that only understand the sample invoices.
 */
import { config } from "../config";
import { ExtractedInvoice, INVOICE_JSON_SCHEMA } from "../schemas";
import { completeJson, type Part } from "./llm";

export const SYSTEM_PROMPT = `You are an expert accounts assistant for Indian businesses.
You read GST tax invoices and record their data exactly.

Rules:
- Copy values exactly as printed. Never invent or "fix" numbers; if the invoice's own math is wrong, record what is printed.
- Amounts are plain numbers in rupees: no commas, no currency symbol.
- invoice_date must be YYYY-MM-DD. Indian invoices usually write dates as DD-MM-YYYY or DD/MM/YYYY.
- subtotal is the taxable value before GST. cgst, sgst, igst are total tax amounts (0 if not charged).
- vendor = the seller who issued the invoice. buyer = bill-to party.
- GSTINs are 15 characters, uppercase, no spaces. Use an empty string for anything not printed.
- Include every line item; amount is the line value before tax.`;

export class ExtractionError extends Error {}

export interface Extraction {
  data: ExtractedInvoice;
  raw: unknown;
  method: "text" | "vision" | "demo";
}

function parse(raw: unknown): ExtractedInvoice {
  return ExtractedInvoice.parse(raw);
}

async function withRetry(parts: Part[]): Promise<{ data: ExtractedInvoice; raw: unknown }> {
  let raw = await completeJson({ system: SYSTEM_PROMPT, parts, schema: INVOICE_JSON_SCHEMA as any, name: "record_invoice" });
  try {
    return { data: parse(raw), raw };
  } catch (e: any) {
    const feedback = `Your previous answer did not match the schema: ${e?.message ?? e}. Answer again, fixing this.`;
    raw = await completeJson({ system: SYSTEM_PROMPT, parts: [...parts, { text: feedback }], schema: INVOICE_JSON_SCHEMA as any, name: "record_invoice" });
    try {
      return { data: parse(raw), raw };
    } catch (e2: any) {
      throw new ExtractionError(`AI answer did not match the invoice format: ${e2?.message ?? e2}`);
    }
  }
}

export async function extract(opts: { text: string; pdf: Uint8Array; isScanned: boolean; hints?: string | null }): Promise<Extraction> {
  if (config().provider === "demo") {
    if (opts.isScanned) {
      throw new ExtractionError(
        "This is a scanned (image-only) PDF. Demo mode can only read digital PDFs. Add a GEMINI_API_KEY (free) to read scans.",
      );
    }
    const raw = demoExtract(opts.text);
    try {
      return { data: parse(raw), raw, method: "demo" };
    } catch (e: any) {
      throw new ExtractionError(`Demo mode could not read this invoice (it only understands the sample layout). Add a GEMINI_API_KEY to read any invoice. (${e?.message ?? e})`);
    }
  }
  if (opts.isScanned) {
    const r = await withRetry([{ pdf: opts.pdf }, { text: "Extract this scanned invoice." }]);
    return { ...r, method: "vision" };
  }
  const intro = opts.hints ? `Notes from past human corrections for this vendor (use them):\n${opts.hints}\n\n---\n` : "";
  const r = await withRetry([{ text: `${intro}Extract this invoice:\n\n${opts.text}` }]);
  return { ...r, method: "text" };
}

/** Rule-based reader for the sample invoices. NOT for real invoices. */
export function demoExtract(text: string): Record<string, unknown> {
  const find = (re: RegExp) => text.match(re)?.[1]?.trim();
  const num = (s?: string) => (s ? parseFloat(s.replace(/,/g, "")) : 0);
  const rawDate = find(/Invoice Date:\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4})/i);
  let iso: string | undefined;
  if (rawDate) {
    const [d, m, y] = rawDate.split(/[-/]/);
    iso = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  const items = [];
  const row = /^\s*\d+\s+(.+?)\s{2,}(\d{4,8})\s+([\d.]+)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = row.exec(text))) {
    items.push({ description: m[1].trim(), hsn_code: m[2], qty: num(m[3]), rate: num(m[4]), amount: num(m[5]) });
  }
  return {
    vendor_name: find(/Seller:\s*(.+?)\s*$/im) ?? "",
    vendor_gstin: find(/Seller GSTIN:\s*([0-9A-Z]{15})/i) ?? null,
    buyer_name: find(/Buyer:\s*(.+?)\s*$/im) ?? null,
    buyer_gstin: find(/Buyer GSTIN:\s*([0-9A-Z]{15})/i) ?? null,
    invoice_number: find(/Invoice No:\s*(\S+)/i) ?? "",
    invoice_date: iso,
    items,
    subtotal: num(find(/Subtotal\s+([\d,]+\.\d{2})/i)),
    cgst: num(find(/CGST[^\n]*?([\d,]+\.\d{2})\s*$/im)),
    sgst: num(find(/SGST[^\n]*?([\d,]+\.\d{2})\s*$/im)),
    igst: num(find(/IGST[^\n]*?([\d,]+\.\d{2})\s*$/im)),
    total: num(find(/^\s*Total\s+([\d,]+\.\d{2})/im)),
  };
}
