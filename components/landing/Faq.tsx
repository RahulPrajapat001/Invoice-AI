"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Plus } from "lucide-react";

const ITEMS = [
  ["Where does my data go?",
    "Invoices and their data are stored in your own Postgres database (for example your free Neon project). Only the invoice text, or the PDF for scans, is sent to the AI provider you choose, to be read."],
  ["What if the AI reads a number wrong?",
    "Every value is re-checked with plain arithmetic and GST rules. If anything doesn't add up, the invoice is marked Check and shown to you with the exact reason, next to the original page."],
  ["Can it read scanned or photographed invoices?",
    "Yes, with an AI key connected (Gemini, Claude or OpenAI). Digital PDFs are read from their text, which is cheaper and more accurate; scanned PDFs are sent to the AI as they are."],
  ["Can I try it without an API key?",
    "Yes. Demo mode reads the included sample invoices with simple rules. A free Gemini key from Google AI Studio lets it read any invoice."],
];

export function Faq({ variant = "dark" }: { variant?: "dark" | "light" }) {
  const [open, setOpen] = useState<number | null>(0);
  const light = variant === "light";
  return (
    <div className={light ? "divide-y-2 divide-lt-edge overflow-hidden rounded-2xl border-2 border-lt-edge bg-lt-card shadow-hard-md" : "divide-y divide-border rounded-xl border border-border bg-surface/60"}>
      {ITEMS.map(([q, a], i) => (
        <div key={q}>
          <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center gap-4 px-6 py-5 text-left">
            <span className="flex-1 font-display text-lg font-bold">{q}</span>
            <motion.span animate={{ rotate: open === i ? 45 : 0 }} className={light ? "grid h-8 w-8 place-items-center rounded-full border-2 border-lt-edge bg-lt-limesoft text-lt-ink" : "grid h-8 w-8 place-items-center rounded-full border border-border-strong text-primary"}>
              <Plus size={16} />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }} className="overflow-hidden">
                <p className={"max-w-2xl px-6 pb-6 leading-relaxed " + (light ? "text-lt-muted" : "text-fg-muted")}>{a}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}
