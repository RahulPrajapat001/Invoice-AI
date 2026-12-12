import Link from "next/link";

/** Logo mark: a document with a check, on a gradient tile. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-2.5">
      <span className="relative grid h-9 w-9 place-items-center rounded-[11px] bg-brand-gradient shadow-glow transition-transform group-hover:rotate-[-6deg]">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M6 2.75h8.5L19 7.25V20a1.25 1.25 0 0 1-1.25 1.25H6A1.25 1.25 0 0 1 4.75 20V4A1.25 1.25 0 0 1 6 2.75Z" stroke="white" strokeWidth="1.6" />
          <path d="M8.5 9.5h7M8.5 13h4" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
          <path d="m11.5 17 1.6 1.6 3.4-3.6" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="font-display text-[22px] font-extrabold tracking-tight text-fg">Bahi</span>
    </Link>
  );
}
