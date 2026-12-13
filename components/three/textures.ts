/**
 * Textures for the 3D hero, drawn with the 2D canvas API at runtime.
 * No image files or font downloads needed.
 */
import * as THREE from "three";

export interface FakeInvoice {
  vendor: string;
  no: string;
  lines: [string, string][];
  gst: string;
  total: string;
  accent: string;
}

export const HERO_INVOICES: FakeInvoice[] = [
  { vendor: "Shree Balaji Distributors", no: "SBD/2026/1187", gst: "10,260.00", total: "67,260.00", accent: "#3B6BFF",
    lines: [["Basmati Rice 25kg", "37,000.00"], ["Toor Dal 1kg", "7,100.00"], ["Sunflower Oil 15L", "12,900.00"]] },
  { vendor: "Western Packaging", no: "WPI-24-0932", gst: "3,679.20", total: "24,119.20", accent: "#7C6CFF",
    lines: [["Corrugated Box 5-ply", "15,400.00"], ["BOPP Tape 48mm", "5,040.00"]] },
  { vendor: "Malnad Spices", no: "MSD/26-27/0458", gst: "2,789.00", total: "58,569.00", accent: "#0EA5E9",
    lines: [["Cardamom 8mm 1kg", "14,250.00"], ["Cashew W320 1kg", "9,800.00"], ["Almonds 1kg", "8,960.00"]] },
];

const FONT = '"Plus Jakarta Sans Variable", "Geist", system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, monospace';

function make(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/** A paper invoice: header band, seller, line items, totals. */
export function invoiceTexture(inv: FakeInvoice): THREE.CanvasTexture {
  return make(640, 860, (c) => {
    c.fillStyle = "#F8FAFF";
    roundRect(c, 0, 0, 640, 860, 28);
    c.fill();
    c.save();
    roundRect(c, 0, 0, 640, 860, 28);
    c.clip();
    c.fillStyle = inv.accent;
    c.fillRect(0, 0, 640, 120);
    c.restore();

    c.fillStyle = "#FFFFFF";
    c.font = `800 40px ${FONT}`;
    c.fillText("TAX INVOICE", 44, 76);
    c.font = `500 20px ${MONO}`;
    c.textAlign = "right";
    c.fillText(inv.no, 596, 74);
    c.textAlign = "left";

    c.fillStyle = "#64718D";
    c.font = `700 17px ${FONT}`;
    c.fillText("SELLER", 44, 176);
    c.fillStyle = "#0F172A";
    c.font = `700 30px ${FONT}`;
    c.fillText(inv.vendor, 44, 214);
    c.fillStyle = "#94A3B8";
    c.font = `500 19px ${MONO}`;
    c.fillText("GSTIN  29AAKFS4821M1ZT", 44, 248);

    c.strokeStyle = "#E2E8F0";
    c.lineWidth = 2;
    c.setLineDash([8, 8]);
    c.beginPath();
    c.moveTo(44, 290);
    c.lineTo(596, 290);
    c.stroke();
    c.setLineDash([]);

    let y = 340;
    for (const [d, a] of inv.lines) {
      c.fillStyle = "#334155";
      c.font = `500 23px ${FONT}`;
      c.fillText(d, 44, y);
      c.font = `500 23px ${MONO}`;
      c.textAlign = "right";
      c.fillText(a, 596, y);
      c.textAlign = "left";
      c.fillStyle = "#EEF2F7";
      c.fillRect(44, y + 18, 552, 2);
      y += 62;
    }

    y = 660;
    c.fillStyle = "#64748B";
    c.font = `500 23px ${FONT}`;
    c.fillText("GST", 330, y);
    c.font = `500 23px ${MONO}`;
    c.textAlign = "right";
    c.fillText("₹" + inv.gst, 596, y);
    c.textAlign = "left";
    c.fillStyle = "#0F172A";
    c.fillRect(330, y + 26, 266, 3);
    c.font = `800 30px ${FONT}`;
    c.fillText("Total", 330, y + 76);
    c.font = `700 30px ${MONO}`;
    c.textAlign = "right";
    c.fillText("₹" + inv.total, 596, y + 76);
    c.textAlign = "left";
  });
}

/** Soft glowing band used as the scanner light. */
export function beamTexture(): THREE.CanvasTexture {
  return make(32, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(91,140,255,0)");
    g.addColorStop(0.42, "rgba(91,140,255,0.35)");
    g.addColorStop(0.5, "rgba(190,210,255,1)");
    g.addColorStop(0.58, "rgba(91,140,255,0.35)");
    g.addColorStop(1, "rgba(91,140,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 32, 256);
  });
}

/** Round rubber stamp: VERIFIED (green) or CHECK (red). */
export function stampTexture(ok: boolean): THREE.CanvasTexture {
  const color = ok ? "#10B981" : "#EF4444";
  return make(400, 400, (c) => {
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = 14;
    c.beginPath();
    c.arc(200, 200, 176, 0, Math.PI * 2);
    c.stroke();
    c.lineWidth = 5;
    c.beginPath();
    c.arc(200, 200, 150, 0, Math.PI * 2);
    c.stroke();
    c.font = `800 ${ok ? 64 : 76}px ${FONT}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(ok ? "VERIFIED" : "CHECK", 200, 205);
    c.font = `700 24px ${FONT}`;
    c.fillText(ok ? "ALL CHECKS PASSED" : "NEEDS A LOOK", 200, 278);
    c.fillText("★  BAHI  ★", 200, 128);
  });
}

/** Small glassy data chip that flies out of the invoice: label + value. */
export function chipTexture(label: string, value: string, tone: "blue" | "green" | "violet"): THREE.CanvasTexture {
  const tones = { blue: "#5B8CFF", green: "#34D399", violet: "#A78BFA" };
  return make(520, 150, (c) => {
    c.fillStyle = "rgba(15,23,41,0.92)";
    roundRect(c, 4, 4, 512, 142, 34);
    c.fill();
    c.strokeStyle = tones[tone];
    c.lineWidth = 4;
    c.stroke();
    c.fillStyle = tones[tone];
    c.beginPath();
    c.arc(66, 75, 22, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = "#0F1729";
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(55, 76);
    c.lineTo(64, 85);
    c.lineTo(79, 66);
    c.stroke();
    c.fillStyle = "#9AA6C3";
    c.font = `700 26px ${FONT}`;
    c.fillText(label.toUpperCase(), 112, 62);
    c.fillStyle = "#E7ECF8";
    c.font = `700 38px ${MONO}`;
    c.fillText(value, 112, 110);
  });
}
