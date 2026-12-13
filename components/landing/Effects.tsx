"use client";
import { motion, useMotionValue, useScroll, useSpring, useTransform } from "framer-motion";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRef } from "react";

/** The three.js scene is loaded only in the browser (it needs WebGL). */
export const HeroScene = dynamic(() => import("../three/HeroScene"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center">
      <div className="h-64 w-48 animate-pulse rounded-lg bg-surface-2/60" />
    </div>
  ),
});

/** Fades content up as it scrolls into view (once). */
export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.7, delay, ease: [0.2, 0.7, 0.2, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** A card that tilts in 3D toward the mouse, with a light that follows the cursor. */
export function TiltCard({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const x = useMotionValue(0.5);
  const y = useMotionValue(0.5);
  const rx = useSpring(useTransform(y, [0, 1], [7, -7]), { stiffness: 200, damping: 18 });
  const ry = useSpring(useTransform(x, [0, 1], [-9, 9]), { stiffness: 200, damping: 18 });
  const glow = useTransform([x, y], ([gx, gy]: number[]) =>
    `radial-gradient(420px circle at ${gx * 100}% ${gy * 100}%, rgb(var(--primary) / 0.14), transparent 45%)`);

  return (
    <div style={{ perspective: 1000 }} className="h-full">
      <motion.div
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          x.set((e.clientX - r.left) / r.width);
          y.set((e.clientY - r.top) / r.height);
        }}
        onMouseLeave={() => { x.set(0.5); y.set(0.5); }}
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
        className={"relative h-full overflow-hidden rounded-xl border border-border bg-surface/80 shadow-card " + className}
      >
        <motion.div className="pointer-events-none absolute inset-0" style={{ background: glow }} />
        <div style={{ transform: "translateZ(30px)" }} className="relative h-full">{children}</div>
      </motion.div>
    </div>
  );
}

/** The app screenshot lies tilted back in 3D and stands up as you scroll to it. */
export function ScrollTiltShowcase({ src, srcDark, alt, variant = "dark" }: { src: string; srcDark?: string; alt: string; variant?: "dark" | "light" }) {
  const light = variant === "light";
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "center center"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [32, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.86, 1]);
  const y = useTransform(scrollYProgress, [0, 1], [60, 0]);

  return (
    <div ref={ref} style={{ perspective: 1400 }} className="relative">
      {!light && <div className="absolute inset-x-[10%] -bottom-10 top-1/3 rounded-full bg-primary-glow/30 blur-[90px]" />}
      <motion.div style={{ rotateX, scale, y, transformOrigin: "50% 100%" }}
        className={light ? "relative overflow-hidden rounded-2xl border-2 border-lt-edge bg-lt-card shadow-hard-lg"
          : "relative overflow-hidden rounded-xl border border-border-strong bg-surface shadow-[0_40px_120px_-30px_rgba(59,107,255,0.45)]"}>
        <div className={light ? "flex items-center gap-2 border-b-2 border-lt-edge bg-lt-card px-4 py-2.5" : "flex items-center gap-2 border-b border-border bg-bg-2 px-4 py-2.5"}>
          <span className="h-3 w-3 rounded-full bg-bad" />
          <span className="h-3 w-3 rounded-full bg-warn" />
          <span className="h-3 w-3 rounded-full bg-ok" />
          <span className={light ? "mx-auto rounded-md bg-lt-bg px-10 py-1 text-xs text-lt-subtle" : "mx-auto rounded-md bg-surface px-10 py-1 text-xs text-fg-subtle"}>localhost:3000/app</span>
        </div>
        {/* One screenshot per theme; CSS shows the one that matches */}
        <Image src={src} alt={alt} width={1800} height={1125} className={srcDark ? "h-auto w-full dark:hidden" : "h-auto w-full"} />
        {srcDark && <Image src={srcDark} alt={alt} width={1800} height={1125} className="hidden h-auto w-full dark:block" />}
      </motion.div>
    </div>
  );
}
