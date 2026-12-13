/** Everything the frontend needs from the API routes (app/api/...), in one place. */

/** The API now lives in the same Next.js app (app/api/...), so requests go to the same site. */
export const API_URL = "";

export type Status = "queued" | "processing" | "approved" | "needs_review" | "rejected" | "failed";

export interface LineItem {
  id?: number;
  description: string;
  hsn_code: string | null;
  qty: number;
  rate: number;
  amount: number;
}

export interface InvoiceSummary {
  id: number;
  status: Status;
  source: string;
  original_filename: string;
  vendor_name: string | null;
  vendor_gstin: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  total: number | null;
  issues: string[];
  created_at: string;
}

export interface InvoiceDetail extends InvoiceSummary {
  buyer_name: string | null;
  buyer_gstin: string | null;
  subtotal: number | null;
  cgst: number;
  sgst: number;
  igst: number;
  extraction_method: string | null;
  error: string | null;
  duplicate_of: number | null;
  notes: string[] | null;
  tally_exported_at: string | null;
  processed_at: string | null;
  reviewed_at: string | null;
  items: LineItem[];
}

export interface Stats {
  total: number;
  today: number;
  by_status: Record<string, number>;
  amount_approved: number;
  gst_approved: number;
  top_vendors: { name: string; count: number; amount: number }[];
  last_7_days: { date: string; count: number }[];
}

export interface Box { page: number; x: number; y: number; w: number; h: number }
export interface Boxes {
  available: boolean;
  reason: string | null;
  fields: Record<string, Box>;
  items: { index: number; description?: Box; amount?: Box }[];
}

export interface VendorProfile {
  id: number;
  gstin: string;
  name: string;
  tally_ledger: string | null;
  invoice_count: number;
  approved_count: number;
  total_spend: number;
  usual_gst_rate: number | null;
  last_invoice_date: string | null;
  corrections_count: number;
  corrected_fields: Record<string, number>;
  recent_corrections: { field: string; wrong: string | null; right: string | null; invoice_id: number | null; at: string | null }[];
}

export type ReconStatus = "matched" | "mismatch" | "missing_in_2b" | "missing_in_books";
export interface ReconAmounts { taxable: number; igst: number; cgst: number; sgst: number; total: number }
export interface ReconRow {
  status: ReconStatus;
  gstin: string | null;
  vendor: string | null;
  invoice_number_books: string | null;
  invoice_number_2b: string | null;
  date: string | null;
  books: ReconAmounts | null;
  twob: ReconAmounts | null;
  diffs: string[];
  invoice_id: number | null;
  note: string | null;
}
export interface ReconSummary {
  matched: number; mismatch: number; missing_in_2b: number; missing_in_books: number;
  itc_in_2b: number; itc_matched: number; itc_at_risk: number; books_count: number; twob_count: number;
}
export interface ReconRun { id: number; filename: string; period: string; summary: ReconSummary; rows: ReconRow[]; created_at: string }

export interface TallySettings {
  company_name: string; purchase_ledger: string; cgst_ledger: string; sgst_ledger: string; igst_ledger: string;
  round_off_ledger: string; party_group: string; create_party_ledgers: boolean; tally_url: string;
}
export interface TallyPreview {
  count: number;
  invoices: {
    id: number; invoice_number: string | null; invoice_date: string | null; vendor_name: string | null;
    party_ledger: string; total: number | null; exported_at: string | null;
    lines: { ledger: string; amount: number; side: "Dr" | "Cr" }[];
  }[];
}
export interface TallyPushResult {
  created: number; altered: number; errors: number; exceptions: number; line_errors: string[];
  sent: number; marked_exported: boolean;
}

export interface AskAnswer {
  mode: "ai" | "demo";
  answer: string;
  title: string | null;
  columns: string[];
  rows: (string | number | null)[][];
  chart: { type: "bar" | "line"; x: string; y: string } | null;
  sql: string | null;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store", ...init });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {}
    throw new Error(detail);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export const api = {
  list: (params: { status?: string; q?: string } = {}) => {
    const sp = new URLSearchParams();
    if (params.status) sp.set("status", params.status);
    if (params.q) sp.set("q", params.q);
    sp.set("limit", "200");
    return request<{ total: number; items: InvoiceSummary[] }>(`/api/invoices?${sp}`);
  },
  get: (id: number) => request<InvoiceDetail>(`/api/invoices/${id}`),
  fileUrl: (id: number) => `${API_URL}/api/invoices/${id}/file`,
  /** Upload one file per request: Vercel rejects request bodies over ~4.5 MB. */
  upload: async (files: File[]) => {
    const out: { id: number; filename: string; status: string; duplicate_file_of: number | null }[] = [];
    for (const f of files) out.push(...(await api.uploadBatch([f])));
    return out;
  },
  uploadBatch: (files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    return request<{ id: number; filename: string; status: string; duplicate_file_of: number | null }[]>(
      "/api/invoices/upload",
      { method: "POST", body: fd },
    );
  },
  update: (id: number, body: Partial<InvoiceDetail>) =>
    request<InvoiceDetail>(`/api/invoices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  approve: (id: number) => request<InvoiceDetail>(`/api/invoices/${id}/approve`, { method: "POST" }),
  reject: (id: number) => request<InvoiceDetail>(`/api/invoices/${id}/reject`, { method: "POST" }),
  process: (id: number) => request<{ id: number; status: string; error?: string }>(`/api/invoices/${id}/process`, { method: "POST" }),
  reprocess: (id: number) => request<InvoiceDetail>(`/api/invoices/${id}/reprocess`, { method: "POST" }),
  remove: (id: number) => request<void>(`/api/invoices/${id}`, { method: "DELETE" }),
  stats: () => request<Stats>("/api/stats"),
  health: () => request<{ ok: boolean; provider: string; model: string | null; database: "postgres" | "local" }>("/api/health"),
  /** Process queued invoices for up to ~45 s (the serverless "worker"). */
  runJobs: () => request<{ processed: { id: number; status: string; error?: string; rate_limited?: boolean }[]; remaining: number; retry_after_ms: number }>("/api/jobs/run", { method: "POST" }),
  checkEmail: () => request<{ queued: number }>("/api/email/check", { method: "POST" }),
  exportUrl: (status = "approved") => `${API_URL}/api/exports/xlsx?status=${status}`,

  // Advanced features
  boxes: (id: number) => request<Boxes>(`/api/invoices/${id}/boxes`),
  vendors: () => request<VendorProfile[]>("/api/vendors"),
  updateVendor: (id: number, body: { name?: string; tally_ledger?: string }) =>
    request<VendorProfile>(`/api/vendors/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
  reconUpload: (file: File, period?: string) => {
    const fd = new FormData();
    fd.append("file", file);
    if (period) fd.append("period", period);
    return request<ReconRun>("/api/recon/gstr2b", { method: "POST", body: fd });
  },
  reconRuns: () => request<Omit<ReconRun, "rows">[]>("/api/recon/runs"),
  reconRun: (id: number) => request<ReconRun>(`/api/recon/runs/${id}`),
  reconExportUrl: (id: number) => `${API_URL}/api/recon/runs/${id}/xlsx`,
  tallySettings: () => request<TallySettings>("/api/tally/settings"),
  saveTallySettings: (body: Partial<TallySettings>) =>
    request<TallySettings>("/api/tally/settings", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    }),
  tallyPreview: (includeExported = false) => request<TallyPreview>(`/api/tally/preview?include_exported=${includeExported}`),
  tallyXmlUrl: (includeExported = false, markExported = false) =>
    `${API_URL}/api/tally/xml?include_exported=${includeExported}&mark_exported=${markExported}`,
  tallyPush: (includeExported = false) =>
    request<TallyPushResult>("/api/tally/push", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ include_exported: includeExported }),
    }),
  tallyReset: (id: number) => request<{ ok: boolean }>(`/api/tally/reset/${id}`, { method: "POST" }),
  ask: (question: string) =>
    request<AskAnswer>("/api/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }),
  askExamples: () => request<{ examples: string[] }>("/api/ask/examples"),
};

/** ₹1,23,456.00 — Indian digit grouping */
export function rupees(n: number | null | undefined, decimals = 2): string {
  if (n === null || n === undefined) return "—";
  return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function shortDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T00:00:00" : iso);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
