"use client";
import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import { useRef, useState } from "react";
import { UploadCloud } from "lucide-react";
import { api } from "@/lib/api";

export function UploadDrop({ onUploaded }: { onUploaded: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  async function send(list: FileList | null) {
    const files = Array.from(list ?? []).filter((f) => f.name.toLowerCase().endsWith(".pdf"));
    if (!files.length) {
      setMessage({ text: "Only PDF invoices can be uploaded.", error: true });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.upload(files);
      const dups = res.filter((r) => r.duplicate_file_of).length;
      setMessage({
        text: `${res.length} invoice${res.length > 1 ? "s" : ""} queued.` + (dups ? ` ${dups} looked like a file you sent before.` : ""),
      });
      onUploaded();
    } catch (e) {
      setMessage({ text: (e as Error).message, error: true });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div>
      <motion.button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}
        animate={over ? { scale: 1.01 } : { scale: 1 }}
        className={clsx(
          "group relative flex w-full items-center gap-5 overflow-hidden rounded-xl border-[1.5px] border-dashed px-6 py-5 text-left transition-colors",
          over ? "border-primary bg-primary-soft" : "border-border-strong bg-surface/50 hover:border-primary/60 hover:bg-surface/80",
        )}
      >
        <div className="pointer-events-none absolute -left-20 top-1/2 h-40 w-40 -translate-y-1/2 rounded-full bg-primary-glow/20 blur-3xl" />
        <motion.span animate={over ? { y: -4, rotate: -6 } : { y: 0, rotate: 0 }}
          className="relative grid h-12 w-12 place-items-center rounded-[14px] bg-brand-gradient text-white shadow-glow">
          <UploadCloud size={21} strokeWidth={2} />
        </motion.span>
        <span className="relative flex-1">
          <span className="block font-display text-[15px] font-bold">{busy ? "Uploading…" : "Drop invoice PDFs here"}</span>
          <span className="block text-sm text-fg-subtle">or click to choose files. Several at once is fine.</span>
        </span>
        <span className="btn-ghost pointer-events-none relative py-2 text-xs">Choose PDFs</span>
      </motion.button>
      <input ref={input} type="file" accept="application/pdf" multiple hidden onChange={(e) => send(e.target.files)} />
      <AnimatePresence>
        {message && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className={clsx("mt-2 text-sm font-medium", message.error ? "text-bad" : "text-ok")}>
            {message.text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
