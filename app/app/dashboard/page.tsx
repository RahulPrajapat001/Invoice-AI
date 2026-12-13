"use client";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api, rupees, Stats } from "@/lib/api";

export default function Dashboard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const load = () => api.stats().then(setStats).catch((e) => setErr(e.message));
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, []);

  if (err) return <p className="p-10 text-bad">Could not reach the backend: {err}</p>;
  if (!stats) return <div className="p-10"><div className="h-10 w-72 animate-pulse rounded bg-surface-2" /></div>;

  const b = stats.by_status;
  const review = b.needs_review ?? 0;
  const max = Math.max(1, ...stats.last_7_days.map((d) => d.count));
  const statusOrder: [string, string, string][] = [
    ["approved", "Verified", "rgb(var(--ok))"],
    ["needs_review", "Check", "rgb(var(--bad))"],
    ["processing", "Reading", "rgb(var(--warn))"],
    ["queued", "Queued", "rgb(var(--fg-subtle))"],
    ["rejected", "Rejected", "rgb(var(--border-strong))"],
    ["failed", "Failed", "rgb(var(--info))"],
  ];

  return (
    <div className="relative mx-auto max-w-6xl px-8 py-8">
      <div className="pointer-events-none absolute -top-32 right-0 h-72 w-96 rounded-full bg-primary-glow/10 blur-[100px]" />
      <header className="mb-8 flex items-end justify-between">
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight">Dashboard</h1>
          <p className="mt-2 text-sm text-fg-muted">Approved figures only. Flagged invoices count once a person approves them.</p>
        </div>
        <a href={api.exportUrl("approved")} className="btn-ghost"><Download size={15} /> Export approved to Excel</a>
      </header>

      <section className="grid grid-cols-4 gap-4">
        <Stat label="Received today" value={stats.today} />
        <Stat label="Approved amount" value={stats.amount_approved} money />
        <Stat label="GST on approved" value={stats.gst_approved} money />
        <div className="card relative overflow-hidden p-5">
          <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-bad/15 blur-2xl" />
          <p className="label">Need a look</p>
          <p className="mt-2 font-display text-4xl font-extrabold tracking-tight text-bad"><Count to={review} /></p>
          {review > 0 && <Link href="/app" className="mt-1 inline-block text-xs text-primary underline underline-offset-2">Go to inbox</Link>}
        </div>
      </section>

      <div className="mt-6 grid grid-cols-[1.4fr_1fr] gap-6">
        <section className="card p-6">
          <p className="label">Invoices received, last 7 days</p>
          <div className="mt-6 flex h-44 items-end gap-3">
            {stats.last_7_days.map((d, i) => (
              <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <span className="num text-xs text-fg-muted">{d.count || ""}</span>
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${(d.count / max) * 100}%` }}
                  transition={{ delay: i * 0.05, type: "spring", stiffness: 120, damping: 18 }}
                  className="w-full max-w-[42px] rounded-t-[8px] bg-gradient-to-t from-primary to-primary-2 shadow-glow"
                  style={{ minHeight: d.count ? 4 : 1, opacity: d.count ? 1 : 0.25 }}
                />
                <span className="text-[11px] text-fg-subtle">
                  {new Date(d.date + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short" })}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="card p-6">
          <p className="label">By status</p>
          <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-surface-2">
            {statusOrder.map(([k, , c]) =>
              b[k] ? (
                <motion.div key={k} initial={{ width: 0 }} animate={{ width: `${(b[k] / Math.max(1, stats.total)) * 100}%` }}
                  transition={{ duration: 0.8 }} style={{ background: c }} />
              ) : null,
            )}
          </div>
          <ul className="mt-5 space-y-2 text-sm">
            {statusOrder.map(([k, label, c]) => (
              <li key={k} className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />
                <span className="flex-1 text-fg-muted">{label}</span>
                <span className="num">{b[k] ?? 0}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card mt-6 p-6">
        <p className="label">Top vendors by approved amount</p>
        {stats.top_vendors.length === 0 ? (
          <p className="mt-3 text-sm text-fg-subtle">No approved invoices yet.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <tbody>
              {stats.top_vendors.map((v) => (
                <tr key={v.name} className="border-t border-border first:border-0">
                  <td className="py-3">{v.name}</td>
                  <td className="py-3 text-right text-fg-subtle">{v.count} invoice{v.count > 1 ? "s" : ""}</td>
                  <td className="num w-44 py-3 text-right">{rupees(v.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, money }: { label: string; value: number; money?: boolean }) {
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary-glow/15 blur-2xl" />
      <p className="label">{label}</p>
      <p className="mt-2 font-display text-4xl font-extrabold tracking-tight"><Count to={value} money={money} /></p>
    </div>
  );
}

/** Numbers count up when they appear. */
function Count({ to, money }: { to: number; money?: boolean }) {
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => (money ? rupees(v, 0) : Math.round(v).toLocaleString("en-IN")));
  useEffect(() => {
    const c = animate(mv, to, { duration: 0.9, ease: "easeOut" });
    return () => c.stop();
  }, [to, mv]);
  return <motion.span>{text}</motion.span>;
}
