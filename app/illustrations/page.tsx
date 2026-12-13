"use client";
import clsx from "clsx";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { IllustrationSlot } from "@/components/illustrations/IllustrationSlot";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ILLUSTRATIONS, type IllustrationName } from "@/lib/illustrations";

/** Illustration kit: every slot, where it is used, its size, and a download of the SVG. */
export default function IllustrationKit() {
  const [placeholders, setPlaceholders] = useState(false);
  const names = Object.keys(ILLUSTRATIONS) as IllustrationName[];

  return (
    <main className="min-h-screen bg-lt-bg text-lt-ink">
      <div className="mx-auto max-w-6xl px-6 py-12">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-lt-muted hover:text-lt-ink"><ArrowLeft size={15} /> Back to site</Link>
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="font-display text-4xl font-extrabold tracking-tight">Illustration kit</h1>
            <p className="mt-2 max-w-2xl text-lt-muted">
              Every illustration slot on the site. Download the SVGs, or replace any slot with your own image in
              <code className="mx-1 rounded bg-lt-card px-1.5 py-0.5 font-mono text-sm ring-1 ring-lt-line">frontend/lib/illustrations.ts</code>.
              Add <code className="rounded bg-lt-card px-1.5 py-0.5 font-mono text-sm ring-1 ring-lt-line">?placeholders=1</code> to any page URL to see the empty frames.
            </p>
          </div>
          <div className="flex items-center gap-3">
          <ThemeToggle />
          <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-lt-edge bg-lt-card px-4 py-2.5 text-sm font-semibold shadow-hard">
            <input type="checkbox" checked={placeholders} onChange={(e) => setPlaceholders(e.target.checked)} className="h-4 w-4 accent-primary" />
            Show as placeholders
          </label>
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {names.map((name) => {
            const cfg = ILLUSTRATIONS[name];
            const spot = name.startsWith("empty");
            return (
              <section key={name} className="overflow-hidden rounded-2xl border-2 border-lt-edge bg-lt-card shadow-hard-md">
                <div className={clsx("grid place-items-center p-6", spot ? "bg-bg-2" : "bg-lt-panel")}>
                  <div className={spot ? "w-full max-w-[300px]" : "w-full max-w-[460px]"}>
                    <IllustrationSlot name={name} forcePlaceholder={placeholders} />
                  </div>
                </div>
                <div className="flex items-center gap-4 border-t-2 border-lt-edge px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold">{cfg.label}</p>
                    <p className="text-sm text-lt-muted">{cfg.where}</p>
                    <p className="mt-1 font-mono text-xs text-lt-subtle">&quot;{name}&quot; · {cfg.width} × {cfg.height}{cfg.src ? ` · custom: ${cfg.src}` : " · built-in"}</p>
                  </div>
                  <a href={`/illustrations/${name}.svg`} download className="inline-flex items-center gap-1.5 rounded-lg border-2 border-lt-edge px-3 py-1.5 text-sm font-semibold hover:bg-lt-bluesoft">
                    <Download size={14} /> SVG
                  </a>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </main>
  );
}
