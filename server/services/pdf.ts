/**
 * Read a PDF with pdf.js (via unpdf, which runs in serverless functions).
 *
 * "Cheapest method first":
 *  - Digital PDF (made by software) -> has real text -> we read it for free and send only TEXT to the AI.
 *  - Scanned PDF (photo of paper)   -> no text      -> we send the PDF itself to a vision-capable AI.
 *
 * We also keep every word's position on the page, for the highlight boxes on the review screen.
 */
import { getDocumentProxy } from "unpdf";

const MAX_PAGES = 5;
const MIN_TEXT_CHARS = 50;

export interface Word {
  page: number;
  text: string;
  norm: string;
  x0: number; x1: number; top: number; bottom: number; // points, top-left origin
  pw: number; ph: number;                               // page size
}

export interface PdfContent {
  pageCount: number;
  text: string;       // layout-ish text: one line per row, wide gaps kept as several spaces
  words: Word[];
  isScanned: boolean;
}

export const normWord = (t: string) => t.trim().toLowerCase().replace(/^(₹|rs\.?|inr)/, "").replace(/^[\s,:;()]+|[\s,:;()]+$/g, "");

export function isPdf(buf: Uint8Array): boolean {
  return buf.length > 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46; // %PDF
}

interface Run { page: number; str: string; x: number; y: number; w: number; h: number; pw: number; ph: number }

export async function readPdf(data: Uint8Array): Promise<PdfContent> {
  const doc = await getDocumentProxy(new Uint8Array(data)); // copy: pdf.js may detach the buffer
  const runs: Run[] = [];
  const pages = Math.min(doc.numPages, MAX_PAGES);
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    for (const item of content.items as any[]) {
      if (!item.str || !item.str.trim()) continue;
      const [a, , , d, e, f] = item.transform as number[];
      const h = item.height || Math.abs(d) || Math.abs(a);
      runs.push({ page: p, str: item.str, x: e, y: vp.height - f - h * 0.8, w: item.width, h, pw: vp.width, ph: vp.height });
    }
  }
  const pageCount = doc.numPages;
  await (doc as any).cleanup?.();

  // Words with positions (a run like "Seller: Shree Balaji" is split; x is spread by character count)
  const words: Word[] = [];
  for (const r of runs) {
    const len = r.str.length || 1;
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(r.str))) {
      const x0 = r.x + (r.w * m.index) / len;
      const x1 = r.x + (r.w * (m.index + m[0].length)) / len;
      words.push({ page: r.page, text: m[0], norm: normWord(m[0]), x0, x1, top: r.y, bottom: r.y + r.h, pw: r.pw, ph: r.ph });
    }
  }

  // Text in reading order: group runs into lines, keep big gaps as several spaces (helps with tables)
  const lines: string[] = [];
  for (let p = 1; p <= pages; p++) {
    const pr = runs.filter((r) => r.page === p).sort((a, b) => a.y - b.y || a.x - b.x);
    const rows: Run[][] = [];
    for (const r of pr) {
      const row = rows.find((rw) => Math.abs(rw[0].y - r.y) < 3);
      if (row) row.push(r);
      else rows.push([r]);
    }
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      let line = "";
      let end = row[0].x;
      for (const r of row) {
        const charW = (r.h || 10) * 0.5;
        const gap = r.x - end;
        if (line) line += " ".repeat(Math.max(1, Math.round(gap / charW)));
        line += r.str;
        end = r.x + r.w;
      }
      lines.push(line);
    }
    if (p < pages) lines.push("", "--- page break ---", "");
  }
  const text = lines.join("\n").trim();
  return { pageCount, text, words, isScanned: text.replace(/\s/g, "").length < MIN_TEXT_CHARS };
}
