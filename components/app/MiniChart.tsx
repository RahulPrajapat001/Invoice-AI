"use client";
import { motion } from "framer-motion";
import { rupees } from "@/lib/api";

type Row = (string | number | null)[];

/** Small bar or line chart drawn with plain SVG, for answers in "Ask your books". */
export function MiniChart({ type, columns, rows, x, y }: { type: "bar" | "line"; columns: string[]; rows: Row[]; x: string; y: string }) {
  const xi = columns.indexOf(x);
  const yi = columns.indexOf(y);
  if (xi < 0 || yi < 0 || rows.length === 0) return null;
  const data = rows.slice(0, 12).map((r) => ({ label: String(r[xi] ?? "—"), value: Number(r[yi] ?? 0) }));
  const max = Math.max(1, ...data.map((d) => d.value));
  const money = /total|amount|gst|tax|spend|sum|cgst|sgst|igst|taxable/i.test(y);
  const fmt = (v: number) => (money ? rupees(v, 0) : v.toLocaleString("en-IN"));

  if (type === "line" && data.length > 1) {
    const W = 600, H = 180, P = 28;
    const pts = data.map((d, i) => [P + (i * (W - 2 * P)) / (data.length - 1), H - P - (d.value / max) * (H - 2 * P)]);
    const path = pts.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join(" ");
    return (
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
        <defs>
          <linearGradient id="mc-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="rgb(var(--primary))" stopOpacity="0.3" />
            <stop offset="100%" stopColor="rgb(var(--primary))" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${path} L${pts[pts.length - 1][0]},${H - P} L${pts[0][0]},${H - P} Z`} fill="url(#mc-fill)" />
        <motion.path d={path} fill="none" stroke="rgb(var(--primary))" strokeWidth="2.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} />
        {pts.map(([px, py], i) => (
          <g key={i}>
            <circle cx={px} cy={py} r="4" fill="rgb(var(--surface))" stroke="rgb(var(--primary-2))" strokeWidth="2" />
            <text x={px} y={H - 8} textAnchor="middle" fontSize="11" fill="rgb(var(--fg-subtle))">{data[i].label}</text>
            <text x={px} y={py - 10} textAnchor="middle" fontSize="11" fill="rgb(var(--fg-muted))">{fmt(data[i].value)}</text>
          </g>
        ))}
      </svg>
    );
  }

  return (
    <div className="space-y-2.5">
      {data.map((d, i) => (
        <div key={d.label + i} className="grid grid-cols-[minmax(0,180px)_1fr_auto] items-center gap-3 text-sm">
          <span className="truncate text-fg-muted">{d.label.replace(/_/g, " ")}</span>
          <div className="h-2.5 overflow-hidden rounded-full bg-bg-2">
            <motion.div className="h-full rounded-full bg-gradient-to-r from-primary to-primary-2"
              initial={{ width: 0 }} animate={{ width: `${(d.value / max) * 100}%` }} transition={{ delay: i * 0.05, duration: 0.6 }} />
          </div>
          <span className="num text-right text-fg">{fmt(d.value)}</span>
        </div>
      ))}
    </div>
  );
}
