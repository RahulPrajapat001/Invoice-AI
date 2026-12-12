"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Code2, MessageSquareText, Sparkles } from "lucide-react";
import { MiniChart } from "@/components/app/MiniChart";
import { PageHeader, PageShell } from "@/components/app/PageHeader";
import { api, AskAnswer, rupees } from "@/lib/api";

type Turn = { id: number; question: string; answer?: AskAnswer; error?: string };

const MONEY_COL = /total|amount|gst|tax|spend|subtotal|cgst|sgst|igst|taxable/i;

export default function AskPage() {
  const [examples, setExamples] = useState<string[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.askExamples().then((r) => setExamples(r.examples)).catch(() => {});
    api.health().then((h) => setProvider(h.provider)).catch(() => {});
  }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns]);

  async function send(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const id = Date.now();
    setTurns((t) => [...t, { id, question: text }]);
    setQ("");
    setBusy(true);
    try {
      const answer = await api.ask(text);
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, answer } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, error: (e as Error).message } : x)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PageShell>
      <PageHeader
        title="Ask your books"
        subtitle="Ask about your invoices in plain English. Answers come from your own data, through a read-only query."
        actions={
          <span className={clsx("pill", provider === "demo" && "!border-warn/30 !bg-warn-bg !text-warn")}>
            <Sparkles size={13} /> {provider === "demo" ? "Demo mode: common questions" : provider ? "AI mode: ask anything" : "…"}
          </span>
        }
      />

      <div className="relative min-h-[50vh] space-y-6 pb-40">
        {turns.length === 0 && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card p-8 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow">
              <MessageSquareText size={24} />
            </span>
            <p className="mt-5 font-display text-2xl font-bold">What would you like to know?</p>
            <p className="mt-1 text-sm text-fg-muted">Try one of these:</p>
            <div className="mx-auto mt-5 flex max-w-3xl flex-wrap justify-center gap-2">
              {examples.map((e) => (
                <button key={e} onClick={() => send(e)} className="rounded-full border border-border-strong bg-bg-2 px-4 py-2 text-sm font-medium text-fg-muted transition-colors hover:border-primary/60 hover:text-fg">
                  {e}
                </button>
              ))}
            </div>
          </motion.div>
        )}

        <AnimatePresence initial={false}>
          {turns.map((t) => (
            <motion.div key={t.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              <div className="flex justify-end">
                <p className="max-w-xl rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm font-medium text-white shadow-glow">{t.question}</p>
              </div>
              {t.answer ? <AnswerCard a={t.answer} /> : t.error ? (
                <p className="max-w-2xl rounded-2xl rounded-bl-md border border-bad/30 bg-bad-bg px-4 py-3 text-sm text-bad">{t.error}</p>
              ) : (
                <div className="flex w-20 items-center gap-1.5 rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3">
                  {[0, 1, 2].map((i) => (
                    <motion.span key={i} className="h-2 w-2 rounded-full bg-primary" animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                      transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />
                  ))}
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
        <div ref={bottom} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(q); }}
        className="glass sticky bottom-6 z-20 flex items-center gap-3 rounded-2xl p-2 pl-5 shadow-card">
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={500}
          placeholder="e.g. How much GST did we pay Malnad Spices this quarter?"
          className="flex-1 bg-transparent py-2 text-[15px] outline-none placeholder:text-fg-subtle" />
        <button type="submit" disabled={busy || !q.trim()} aria-label="Ask" className="btn h-11 w-11 !p-0">
          <ArrowUp size={18} />
        </button>
      </form>
    </PageShell>
  );
}

function AnswerCard({ a }: { a: AskAnswer }) {
  const [showSql, setShowSql] = useState(false);
  const idCol = a.columns.indexOf("id");
  const showTable = a.rows.length > 0 && !(a.rows.length === 1 && a.columns.length <= 1);
  return (
    <div className="card max-w-4xl overflow-hidden rounded-2xl rounded-bl-md">
      <div className="p-5">
        <p className="text-[15px] leading-relaxed text-fg">{a.answer}</p>
        {a.title && <p className="label !mb-0 mt-4">{a.title}</p>}
      </div>
      {a.chart && a.rows.length > 0 && (
        <div className="border-t border-border px-5 py-5">
          <MiniChart type={a.chart.type} columns={a.columns} rows={a.rows} x={a.chart.x} y={a.chart.y} />
        </div>
      )}
      {showTable && (
        <div className="max-h-80 overflow-auto border-t border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-bg-2 text-left text-[11px] uppercase tracking-[0.08em] text-fg-subtle">
              <tr>{a.columns.map((c) => <th key={c} className="px-5 py-2.5 font-semibold">{c.replace(/_/g, " ")}</th>)}</tr>
            </thead>
            <tbody>
              {a.rows.map((r, i) => (
                <tr key={i} className="border-t border-border/70">
                  {r.map((v, j) => (
                    <td key={j} className={clsx("px-5 py-2.5", typeof v === "number" && "num text-right")}>
                      {j === idCol && typeof v === "number" ? (
                        <Link href={`/app/invoices/${v}`} className="text-primary underline-offset-2 hover:underline">#{v}</Link>
                      ) : typeof v === "number" && MONEY_COL.test(a.columns[j]) ? rupees(v) : (v ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {a.sql && (
        <div className="border-t border-border bg-bg-2/60 px-5 py-2.5">
          <button onClick={() => setShowSql(!showSql)} className="flex items-center gap-1.5 text-xs font-semibold text-fg-subtle hover:text-fg">
            <Code2 size={13} /> {showSql ? "Hide" : "How I got this"} ({a.mode === "ai" ? "AI-written SQL" : "demo rules"}, run read-only)
          </button>
          {showSql && <pre className="num mt-2 whitespace-pre-wrap text-[12px] leading-relaxed text-fg-muted">{a.sql}</pre>}
        </div>
      )}
    </div>
  );
}
