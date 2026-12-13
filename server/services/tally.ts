/**
 * Export approved invoices to TallyPrime as Purchase vouchers.
 *   1. Download an XML file -> TallyPrime: Import > Transactions (or Masters & Vouchers).
 *   2. Or send directly to TallyPrime's XML server (http://<pc>:9000). Note: on Vercel, "send directly"
 *      only works if that Tally address is reachable from the internet; normally use the XML download.
 *
 *   Debit   Purchase ledger (subtotal), Input CGST/SGST/IGST (tax), Round Off (small difference)
 *   Credit  Supplier (party) ledger (total), with a bill reference = invoice number
 * Tally XML sign convention: debit = ISDEEMEDPOSITIVE Yes + negative AMOUNT; credit = No + positive. Every voucher sums to zero.
 */
import { getDb, type Queryable } from "../db";

export const DEFAULTS = {
  company_name: "",
  purchase_ledger: "Purchase",
  cgst_ledger: "Input CGST",
  sgst_ledger: "Input SGST",
  igst_ledger: "Input IGST",
  round_off_ledger: "Round Off",
  party_group: "Sundry Creditors",
  create_party_ledgers: true,
  tally_url: "http://localhost:9000",
};
export type TallySettings = typeof DEFAULTS;

export async function getSettings(q?: Queryable): Promise<TallySettings> {
  const db = q ?? (await getDb());
  const [row] = await db.query("SELECT value FROM settings WHERE key = 'tally'");
  return { ...DEFAULTS, ...(row?.value ?? {}) };
}

export async function saveSettings(values: Partial<TallySettings>): Promise<TallySettings> {
  const clean = Object.fromEntries(Object.entries(values).filter(([k, v]) => k in DEFAULTS && v !== undefined && v !== null));
  const merged = { ...(await getSettings()), ...clean };
  const db = await getDb();
  await db.query("INSERT INTO settings (key, value) VALUES ('tally', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(merged)]);
  return merged;
}

export async function pendingInvoices(includeExported = false) {
  const db = await getDb();
  return db.query(`SELECT * FROM invoices WHERE status = 'approved' ${includeExported ? "" : "AND tally_exported_at IS NULL"} ORDER BY invoice_date, id`);
}

export async function partyLedger(inv: any, q?: Queryable): Promise<string> {
  const db = q ?? (await getDb());
  if (inv.vendor_gstin) {
    const [v] = await db.query("SELECT tally_ledger FROM vendors WHERE gstin = $1", [inv.vendor_gstin]);
    if (v?.tally_ledger) return v.tally_ledger;
  }
  return inv.vendor_name || "Unknown supplier";
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export function voucherLines(inv: any, s: TallySettings, party: string): [string, number, boolean][] {
  const lines: [string, number, boolean][] = [[s.purchase_ledger, r2(+inv.subtotal || 0), true]];
  ([["cgst", s.cgst_ledger], ["sgst", s.sgst_ledger], ["igst", s.igst_ledger]] as const).forEach(([k, ledger]) => {
    const v = r2(+inv[k] || 0);
    if (v) lines.push([ledger, v, true]);
  });
  const total = r2(+inv.total || 0);
  const diff = r2(total - r2(lines.reduce((a, l) => a + l[1], 0)));
  if (diff > 0) lines.push([s.round_off_ledger, diff, true]);
  else if (diff < 0) lines.push([s.round_off_ledger, -diff, false]);
  lines.push([party, total, false]);
  return lines;
}

const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const tag = (name: string, value: unknown, indent: string) => `${indent}<${name}>${esc(value)}</${name}>`;
const ymd = (iso: string | null) => (iso ? iso.replace(/-/g, "") : "");

export async function buildXml(invoices: any[]): Promise<string> {
  const db = await getDb();
  const s = await getSettings(db);
  const out: string[] = ['<?xml version="1.0" encoding="utf-8"?>', "<ENVELOPE>", "  <HEADER>", "    <TALLYREQUEST>Import Data</TALLYREQUEST>", "  </HEADER>",
    "  <BODY>", "    <IMPORTDATA>", "      <REQUESTDESC>", "        <REPORTNAME>All Masters</REPORTNAME>"];
  if (s.company_name) out.push("        <STATICVARIABLES>", tag("SVCURRENTCOMPANY", s.company_name, "          "), "        </STATICVARIABLES>");
  out.push("      </REQUESTDESC>", "      <REQUESTDATA>");

  const parties = new Map<number, string>();
  for (const inv of invoices) parties.set(inv.id, await partyLedger(inv, db));

  if (s.create_party_ledgers) {
    const seen = new Set<string>();
    for (const inv of invoices) {
      const name = parties.get(inv.id)!;
      if (seen.has(name)) continue;
      seen.add(name);
      out.push("        <TALLYMESSAGE>", `          <LEDGER NAME="${esc(name)}" ACTION="Create">`, "            <NAME.LIST>", tag("NAME", name, "              "), "            </NAME.LIST>",
        tag("PARENT", s.party_group, "            "), tag("ISBILLWISEON", "Yes", "            "));
      if (inv.vendor_gstin) out.push(tag("PARTYGSTIN", inv.vendor_gstin, "            "));
      out.push("          </LEDGER>", "        </TALLYMESSAGE>");
    }
  }

  for (const inv of invoices) {
    const party = parties.get(inv.id)!;
    const ref = inv.invoice_number || String(inv.id);
    out.push("        <TALLYMESSAGE>", '          <VOUCHER VCHTYPE="Purchase" ACTION="Create" OBJVIEW="Accounting Voucher View">');
    const I = "            ";
    out.push(tag("DATE", ymd(inv.invoice_date), I), tag("VOUCHERTYPENAME", "Purchase", I), tag("VOUCHERNUMBER", ref, I), tag("REFERENCE", inv.invoice_number ?? "", I),
      tag("REFERENCEDATE", ymd(inv.invoice_date), I), tag("PARTYLEDGERNAME", party, I));
    if (inv.vendor_gstin) out.push(tag("PARTYGSTIN", inv.vendor_gstin, I));
    out.push(tag("NARRATION", `Bahi invoice #${inv.id}: ${inv.invoice_number} from ${inv.vendor_name}`, I));
    for (const [ledger, amount, debit] of voucherLines(inv, s, party)) {
      out.push(`${I}<ALLLEDGERENTRIES.LIST>`, tag("LEDGERNAME", ledger, I + "  "), tag("ISDEEMEDPOSITIVE", debit ? "Yes" : "No", I + "  "),
        tag("AMOUNT", (debit ? -amount : amount).toFixed(2), I + "  "));
      if (ledger === party && !debit) {
        out.push(`${I}  <BILLALLOCATIONS.LIST>`, tag("NAME", ref, I + "    "), tag("BILLTYPE", "New Ref", I + "    "), tag("AMOUNT", amount.toFixed(2), I + "    "), `${I}  </BILLALLOCATIONS.LIST>`);
      }
      out.push(`${I}</ALLLEDGERENTRIES.LIST>`);
    }
    out.push("          </VOUCHER>", "        </TALLYMESSAGE>");
  }
  out.push("      </REQUESTDATA>", "    </IMPORTDATA>", "  </BODY>", "</ENVELOPE>", "");
  return out.join("\n");
}

export function parseResponse(text: string) {
  const n = (name: string) => Number(text.match(new RegExp(`<${name}>\\s*(-?\\d+)\\s*</${name}>`))?.[1] ?? 0);
  const lineErrors = [...text.matchAll(/<LINEERROR>([\s\S]*?)<\/LINEERROR>/g)].map((m) => m[1].trim()).slice(0, 10);
  return { created: n("CREATED"), altered: n("ALTERED"), errors: n("ERRORS"), exceptions: n("EXCEPTIONS"), line_errors: lineErrors };
}

export async function pushToTally(url: string, xml: string) {
  let text: string;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/xml; charset=utf-8" }, body: xml, signal: AbortSignal.timeout(15_000) });
    text = await res.text();
  } catch {
    throw new Error(`Could not reach Tally at ${url}. Is TallyPrime open with a company loaded and its XML server turned on (port 9000)? `
      + "When Bahi runs on Vercel, Tally on your PC is usually not reachable: download the XML file and import it instead.");
  }
  return { ...parseResponse(text), raw: text.slice(0, 2000) };
}
