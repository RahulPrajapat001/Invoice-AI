"use client";
/**
 * Draws the original PDF in the browser with pdf.js (via unpdf). The server only sends the PDF
 * file; no page images are made on the server (Vercel functions have no canvas).
 * Each page becomes a <canvas>; the highlight boxes are positioned over it by the parent.
 */
import { useEffect, useRef, useState } from "react";

export function usePdfPages(url: string) {
  const [pages, setPages] = useState<{ width: number; height: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const docRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;
    setPages([]);
    setError(null);
    (async () => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`Could not load the PDF (${res.status})`);
        const data = new Uint8Array(await res.arrayBuffer());
        const { getDocumentProxy } = await import("unpdf");
        const doc = await getDocumentProxy(data);
        if (cancelled) return;
        docRef.current = doc;
        const sizes = [];
        for (let i = 1; i <= Math.min(doc.numPages, 5); i++) {
          const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
          sizes.push({ width: vp.width, height: vp.height });
        }
        if (!cancelled) setPages(sizes);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    })();
    return () => { cancelled = true; };
  }, [url]);

  return { pages, error, doc: docRef };
}

export function PdfCanvas({ doc, pageNumber, className }: { doc: React.MutableRefObject<any>; pageNumber: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let task: any;
    (async () => {
      const d = doc.current;
      if (!d || !canvas.current) return;
      const page = await d.getPage(pageNumber);
      const scale = Math.min(2.5, (window.devicePixelRatio || 1) * 1.4);
      const vp = page.getViewport({ scale });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      task = page.render({ canvasContext: ctx, viewport: vp, canvas: c });
      await task.promise.catch(() => {});
    })();
    return () => { task?.cancel?.(); };
  }, [doc, pageNumber]);
  return <canvas ref={canvas} className={className} data-pdf-page={pageNumber} />;
}
