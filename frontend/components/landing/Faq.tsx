"use client";
import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import { Plus } from "lucide-react";

const ITEMS = [
  ["Where does my data go?",
    "Bahi runs on your own computer or server. Invoices and the database stay there. Only the invoice text (or page image, for scans) is sent to the AI provider you choose, to be read."],
  ["What if the AI reads a number wrong?",
    "Every value is re-checked with plain arithmetic and GST rules. If anything doesn't add up, the invoice is marked Check and shown to you with the exact reason, next to the original page."],
  ["Can it read scanned or photographed invoices?",
    "Yes, with Claude or OpenAI connected. Digital PDFs are read from their text, which is cheaper and more accurate; scans are sent as images to a vision model."],
  ["Can I try it without an API key?",
    "Yes. Demo mode reads the included sample invoices with simple rules, so you can see the whole flow before connecting an AI provider."],
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="divide-y divide-border rounded-xl border border-border bg-surface/60">
      {ITEMS.map(([q, a], i) => (
        <div key={q}>
          <button onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center gap-4 px-6 py-5 text-left">
            <span className="flex-1 font-display text-lg font-bold">{q}</span>
            <motion.span animate={{ rotate: open === i ? 45 : 0 }} className="grid h-8 w-8 place-items-center rounded-full border border-border-strong text-primary">
              <Plus size={16} />
            </motion.span>
          </button>
          <AnimatePresence initial={false}>
            {open === i && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.3 }} className="overflow-hidden">
                <p className="max-w-2xl px-6 pb-6 leading-relaxed text-fg-muted">{a}</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      ))}
    </div>
  );
}
