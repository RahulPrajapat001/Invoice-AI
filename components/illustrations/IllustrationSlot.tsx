"use client";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { ILLUSTRATIONS, type IllustrationName } from "@/lib/illustrations";
import { CheckIllustration, LedgerIllustration, MatchIllustration, ReadIllustration } from "./Features";
import { HeroIllustration } from "./Hero";
import type { Tone } from "./kit";
import { EmptyAskSpot, EmptyInboxSpot, EmptyReconSpot, EmptyVendorsSpot } from "./Spots";

const BUILT_IN: Record<IllustrationName, (p: { tone?: Tone }) => JSX.Element> = {
  hero: () => <HeroIllustration />,
  read: () => <ReadIllustration />,
  check: () => <CheckIllustration />,
  match: () => <MatchIllustration />,
  ledger: () => <LedgerIllustration />,
  emptyInbox: (p) => <EmptyInboxSpot {...p} />,
  emptyVendors: (p) => <EmptyVendorsSpot {...p} />,
  emptyRecon: (p) => <EmptyReconSpot {...p} />,
  emptyAsk: (p) => <EmptyAskSpot {...p} />,
};

function usePlaceholderMode(): boolean {
  const [on, setOn] = useState(process.env.NEXT_PUBLIC_ILLUSTRATION_PLACEHOLDERS === "1");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("placeholders") === "1") setOn(true);
  }, []);
  return on;
}

/**
 * Renders one illustration slot: your own image if `src` is set in lib/illustrations.ts,
 * otherwise the built-in drawing, or a labelled placeholder frame in placeholder mode.
 */
export function IllustrationSlot({ name, tone, className, forcePlaceholder = false }: {
  name: IllustrationName; tone?: Tone; className?: string; forcePlaceholder?: boolean;
}) {
  const cfg = ILLUSTRATIONS[name];
  const placeholders = usePlaceholderMode() || forcePlaceholder;

  if (placeholders) {
    return (
      <div
        className={clsx("relative grid place-items-center overflow-hidden rounded-xl border-2 border-dashed border-border-strong text-center text-fg-muted", className)}
        style={{
          aspectRatio: `${cfg.width} / ${cfg.height}`,
          background: "repeating-linear-gradient(45deg, rgb(var(--surface-2)), rgb(var(--surface-2)) 10px, rgb(var(--bg-2)) 10px, rgb(var(--bg-2)) 20px)",
        }}
        data-slot={name}
      >
        <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="0" x2="100%" y2="100%" stroke="rgb(var(--border))" strokeWidth="1.5" />
          <line x1="100%" y1="0" x2="0" y2="100%" stroke="rgb(var(--border))" strokeWidth="1.5" />
        </svg>
        <div className="relative rounded-lg bg-surface px-4 py-3 shadow-hard ring-2 ring-lt-edge dark:ring-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Illustration slot</p>
          <p className="mt-1 text-sm font-semibold">{cfg.label}</p>
          <p className="mt-0.5 font-mono text-xs opacity-70">&quot;{name}&quot; · {cfg.width} × {cfg.height}</p>
        </div>
      </div>
    );
  }

  if (cfg.src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={cfg.src} alt={cfg.label} width={cfg.width} height={cfg.height} className={clsx("h-auto w-full", className)} data-slot={name} />;
  }

  const Drawing = BUILT_IN[name];
  return (
    <div className={className} data-slot={name}>
      <Drawing tone={tone} />
    </div>
  );
}
