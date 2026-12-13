"use client";
import clsx from "clsx";
import { motion } from "framer-motion";
import type { Status } from "@/lib/api";

const STYLES: Record<Status, { label: string; cls: string }> = {
  approved: { label: "Verified", cls: "text-ok bg-ok-bg border-ok/30" },
  needs_review: { label: "Check", cls: "text-bad bg-bad-bg border-bad/30" },
  queued: { label: "Queued", cls: "text-fg-muted bg-surface-2 border-border-strong" },
  processing: { label: "Reading", cls: "text-warn bg-warn-bg border-warn/30" },
  rejected: { label: "Rejected", cls: "text-fg-subtle bg-surface-2 border-border line-through" },
  failed: { label: "Failed", cls: "text-bad bg-transparent border-bad/50" },
};

/** Status badge. `pop` plays a stamp-down animation (used right after approving). */
export function Stamp({ status, pop = false, size = "sm" }: { status: Status; pop?: boolean; size?: "sm" | "lg" }) {
  const s = STYLES[status] ?? STYLES.queued;
  const busy = status === "processing" || status === "queued";
  return (
    <motion.span
      key={status}
      initial={pop ? { scale: 1.7, opacity: 0, rotate: -10 } : false}
      animate={{ scale: 1, opacity: 1, rotate: 0 }}
      transition={{ type: "spring", stiffness: 500, damping: 22 }}
      className={clsx(
        "inline-flex select-none items-center gap-1.5 rounded-full border font-semibold",
        size === "sm" ? "px-2.5 py-0.5 text-[11px]" : "px-3.5 py-1 text-sm",
        s.cls,
      )}
    >
      <span className={clsx("h-1.5 w-1.5 rounded-full bg-current", busy && "animate-pulse")} />
      {s.label}
    </motion.span>
  );
}
