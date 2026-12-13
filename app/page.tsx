import Link from "next/link";
import {
  ArrowRight, Brain, CheckCircle2, FileOutput, GitCompareArrows, Inbox, MailOpen, MessageSquareText, ScanLine, Server,
  ShieldCheck, TableProperties, Zap,
} from "lucide-react";
import { IllustrationSlot } from "@/components/illustrations/IllustrationSlot";
import { Faq } from "@/components/landing/Faq";
import { Reveal, ScrollTiltShowcase } from "@/components/landing/Effects";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { IllustrationName } from "@/lib/illustrations";

/*
 * Landing page, light theme: paper backgrounds, ink outlines, hard shadows,
 * electric blue + lime. The app screens (/app/...) keep the dark theme.
 * Illustrations come from slots: see lib/illustrations.ts and /illustrations.
 * (The earlier 3D hero is still available: components/three/HeroScene.tsx.)
 */

const NAV: [string, string][] = [["Features", "#features"], ["GST tools", "#gst"], ["How it works", "#how"], ["Checks", "#checks"], ["FAQ", "#faq"]];

const FEATURES: { slot: IllustrationName; title: string; body: string; chips: string[] }[] = [
  {
    slot: "read",
    title: "Reads any GST invoice",
    body: "Vendor, GSTIN, line items with HSN, CGST/SGST/IGST and totals. Digital PDFs and scanned copies.",
    chips: ["GSTIN", "HSN", "IGST", "Scans"],
  },
  {
    slot: "check",
    title: "Checks every single number",
    body: "Plain arithmetic re-checks what the AI read: line math, totals, GST type by state, GSTIN checksum, duplicates.",
    chips: ["Line math", "Totals", "Place of supply"],
  },
  {
    slot: "ledger",
    title: "Files it, then answers you",
    body: "Clean invoices go to Excel or Tally. Ask questions in plain English and get the answer as a number or a chart.",
    chips: ["Tally XML", "Excel", "Ask your books"],
  },
];

const GST_TOOLS = [
  { icon: GitCompareArrows, title: "GSTR-2B match", body: "Upload the portal file; see what matched, what differs and which credit is at risk." },
  { icon: FileOutput, title: "Tally export", body: "Approved invoices become balanced Purchase vouchers, by file or sent straight to TallyPrime." },
  { icon: MessageSquareText, title: "Ask your books", body: "\"How much GST did we pay this quarter?\" Answered from your data, read-only." },
  { icon: Brain, title: "Vendor memory", body: "Every correction you make is remembered and applied to that vendor's next invoice." },
];

const STEPS = [
  { icon: Inbox, title: "Arrives", body: "Upload PDFs or forward them to an inbox." },
  { icon: ScanLine, title: "Read", body: "AI pulls out every field into a fixed format." },
  { icon: ShieldCheck, title: "Checked", body: "Ten rules re-check each value with code." },
  { icon: TableProperties, title: "Filed", body: "Clean rows to your books; doubts come to you." },
];

const CHECKS = [
  ["Line math", "Line 2: 30 × ₹245.00 = ₹7,350.00, but invoice says ₹8,250.00"],
  ["Items vs subtotal", "Items add up to ₹11,375.00, but subtotal is ₹11,500.00"],
  ["Tax vs total", "Subtotal + GST = ₹18,113.00, but total is ₹17,900.00"],
  ["Place of supply", "Vendor in Tamil Nadu, buyer in Karnataka: IGST expected"],
  ["GSTIN checksum", "29AAKFS4821M1ZA: checksum digit does not match"],
  ["Duplicates", "Possible duplicate of invoice #41 (same GSTIN and number)"],
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <span className="lpill">{children}</span>;
}

export default function Landing() {
  return (
    <main className="min-h-screen overflow-x-hidden bg-lt-bg font-sans text-lt-ink">
      {/* Hero shell (rounded panel like the brand mock) */}
      <div className="px-3 pt-3 sm:px-6 sm:pt-6">
        <div className="relative mx-auto max-w-[1220px] overflow-hidden rounded-[28px] border border-lt-line bg-lt-panel dark:bg-[radial-gradient(ellipse_at_90%_30%,rgba(79,191,138,0.16),transparent_55%),radial-gradient(ellipse_at_0%_100%,rgba(79,191,138,0.10),transparent_50%)]">
          {/* Nav */}
          <header className="sticky top-0 z-50 border-b border-lt-line bg-lt-card/90 backdrop-blur">
            <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
              <Logo variant="light" />
              <nav className="hidden items-center gap-8 text-[15px] font-medium text-lt-ink md:flex">
                {NAV.map(([l, h]) => <a key={h} href={h} className="transition-colors hover:text-lt-blue">{l}</a>)}
              </nav>
              <div className="flex items-center gap-3">
                <ThemeToggle />
                <Link href="/app" className="lbtn">Open dashboard <ArrowRight size={15} /></Link>
              </div>
            </div>
          </header>

          {/* Hero */}
          <section className="lgrid relative">
            <div className="mx-auto grid max-w-6xl items-center gap-8 px-6 pb-16 pt-14 lg:grid-cols-[1fr_1.05fr]">
              <div>
                <Reveal><Eyebrow><Zap size={13} /> AI reads it. Arithmetic checks it.</Eyebrow></Reveal>
                <Reveal delay={0.08}>
                  <h1 className="mt-7 font-display text-[50px] font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-[66px]">
                    Invoices in.
                    <br />
                    <span className="whitespace-nowrap">
                      <span className="hl-blue">Clean</span>{" "}
                      <span className="hl-lime">books<span className="hl-plain"> out</span></span>
                      <span className="text-lt-blue dark:text-lt-ink">.</span>
                    </span>
                  </h1>
                </Reveal>
                <Reveal delay={0.16}>
                  <p className="mt-9 font-display text-2xl font-bold"><span className="hl-gold">Read.</span> Check. File.</p>
                  <p className="mt-3 max-w-lg text-lg leading-relaxed text-lt-muted">
                    Bahi reads every GST invoice you receive, verifies each number with real rules, and files the clean
                    ones. You only look at the few that don&apos;t add up.
                  </p>
                </Reveal>
                <Reveal delay={0.24}>
                  <div className="mt-9 flex flex-wrap items-center gap-4">
                    <Link href="/app" className="lbtn px-6 py-3 text-[15px]">Try it with sample invoices <ArrowRight size={16} /></Link>
                    <a href="#how" className="lbtn-ghost px-6 py-3 text-[15px]">See how it works</a>
                  </div>
                </Reveal>
                <Reveal delay={0.32}>
                  <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-lt-muted">
                    {([[Server, "Your own database"], [CheckCircle2, "10 automatic checks"], [MailOpen, "Email intake"]] as const).map(([I, t]) => (
                      <li key={t} className="flex items-center gap-2"><I size={15} className="text-lt-blue" />{t}</li>
                    ))}
                  </ul>
                </Reveal>
              </div>
              <Reveal delay={0.1}>
                <IllustrationSlot name="hero" className="mx-auto w-full max-w-[580px]" />
              </Reveal>
            </div>
          </section>
        </div>
      </div>

      {/* Features */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24">
        <Reveal className="text-center">
          <Eyebrow>Built for Indian businesses</Eyebrow>
          <h2 className="mx-auto mt-6 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            For accountants, distributors and shops <span className="underline decoration-lt-lime decoration-[5px] underline-offset-[10px] dark:text-lt-blue dark:no-underline">drowning in PDFs</span>
          </h2>
          <p className="mx-auto mt-7 max-w-2xl text-lg text-lt-muted">
            Stop typing invoice details into Excel or Tally by hand. Let the boring part run itself, with a person in charge.
          </p>
        </Reveal>
        <div className="mt-14 grid gap-7 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.1} className="h-full">
              <article className="lcard flex h-full flex-col overflow-hidden">
                <div className="border-b-2 border-lt-edge bg-lt-panel px-5 pt-5">
                  <IllustrationSlot name={f.slot} />
                </div>
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="font-display text-xl font-extrabold">{f.title}</h3>
                  <p className="mt-2.5 flex-1 leading-relaxed text-lt-muted">{f.body}</p>
                  <div className="mt-5 flex flex-wrap gap-2">
                    {f.chips.map((c) => (
                      <span key={c} className="rounded-full border-[1.5px] border-lt-line bg-lt-panel px-3 py-1 text-xs font-semibold text-lt-muted">{c}</span>
                    ))}
                  </div>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* GST tools */}
      <section id="gst" className="scroll-mt-24 border-y-2 border-lt-edge bg-lt-card">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-24 lg:grid-cols-[1fr_1.05fr]">
          <div>
            <Reveal>
              <Eyebrow>GST work, done</Eyebrow>
              <h2 className="mt-6 font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
                Reading is step one. <span className="underline decoration-lt-blue decoration-[5px] underline-offset-[10px] dark:text-lt-blue dark:no-underline">The rest is handled too.</span>
              </h2>
            </Reveal>
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {GST_TOOLS.map((t, i) => (
                <Reveal key={t.title} delay={i * 0.08}>
                  <div className="flex gap-3.5">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border-2 border-lt-edge bg-lt-bluesoft text-lt-blue shadow-hard">
                      <t.icon size={18} strokeWidth={2} />
                    </span>
                    <div>
                      <h3 className="font-display text-[17px] font-bold">{t.title}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-lt-muted">{t.body}</p>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
          <Reveal delay={0.1}>
            <div className="rounded-2xl border-2 border-lt-edge bg-lt-panel p-6 shadow-hard-lg">
              <IllustrationSlot name="match" />
            </div>
          </Reveal>
        </div>
      </section>

      {/* Showcase */}
      <section className="mx-auto max-w-6xl px-6 pb-12 pt-24">
        <Reveal className="mb-12 text-center">
          <Eyebrow>The review desk</Eyebrow>
          <h2 className="mx-auto mt-6 max-w-2xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            The invoice on the left. The facts on the right.
          </h2>
        </Reveal>
        <ScrollTiltShowcase variant="light" src="/screenshot-review.png" srcDark="/screenshot-review-dark.png" alt="Bahi review screen: the original invoice beside the extracted data and its checks" />
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24">
        <Reveal className="text-center">
          <Eyebrow>How it works</Eyebrow>
          <h2 className="mt-6 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">A clerk who never sleeps</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-lt-muted">and asks for help when unsure.</p>
        </Reveal>
        <div className="relative mt-16 grid gap-8 md:grid-cols-4">
          <div className="absolute left-[12%] right-[12%] top-8 hidden border-t-2 border-dashed border-lt-edge/30 md:block" />
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i * 0.12} className="relative text-center">
              <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-2xl border-2 border-lt-edge bg-lt-card shadow-hard">
                <s.icon size={24} className="text-lt-blue" strokeWidth={2} />
                <span className="num absolute -right-3 -top-3 grid h-7 w-7 place-items-center rounded-full border-2 border-lt-edge bg-lt-lime text-[12px] font-bold text-lt-ink">{i + 1}</span>
              </div>
              <h3 className="mt-5 font-display text-xl font-extrabold">{s.title}</h3>
              <p className="mx-auto mt-2 max-w-[220px] text-lt-muted">{s.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Checks */}
      <section id="checks" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.35fr]">
          <Reveal>
            <Eyebrow>The checks</Eyebrow>
            <h2 className="mt-6 font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              AI reads. <span className="underline decoration-lt-lime decoration-[5px] underline-offset-[10px] dark:text-lt-lime dark:no-underline">Arithmetic decides.</span>
            </h2>
            <p className="mt-6 text-lg leading-relaxed text-lt-muted">
              Language models are great readers and unreliable calculators. So every value is re-checked by ordinary
              code. It catches the model&apos;s misreads, and the vendor&apos;s own mistakes too.
            </p>
          </Reveal>
          <div className="grid gap-4 sm:grid-cols-2">
            {CHECKS.map(([name, example], i) => (
              <Reveal key={name} delay={i * 0.06} className="h-full">
                <div className="h-full rounded-xl border-2 border-lt-edge bg-lt-card p-5 shadow-hard transition-transform hover:-translate-y-0.5">
                  <p className="flex items-center gap-2 text-sm font-bold"><span className="h-2.5 w-2.5 rounded-full border-[1.5px] border-lt-edge bg-lt-red" />{name}</p>
                  <p className="num mt-3 rounded-lg bg-lt-redsoft px-3 py-2 text-[12.5px] leading-relaxed text-lt-red">{example}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto max-w-4xl scroll-mt-24 px-6 py-24">
        <Reveal className="mb-10 text-center">
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="mt-6 font-display text-4xl font-extrabold tracking-tight">Questions people ask</h2>
        </Reveal>
        <Reveal><Faq variant="light" /></Reveal>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-6 pb-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-[28px] border-2 border-lt-edge bg-lt-blue px-8 py-16 text-center text-white shadow-hard-lg dark:border dark:bg-lt-card dark:bg-[radial-gradient(ellipse_at_50%_0%,rgba(79,191,138,0.22),transparent_60%)]">
            <div className="lgrid absolute inset-0 opacity-40 invert dark:invert-0" />
            <div className="relative">
              <h2 className="mx-auto max-w-2xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
                Your books, <span className="underline decoration-lt-lime decoration-[5px] underline-offset-[10px] dark:text-lt-lime dark:no-underline">without the typing.</span>
              </h2>
              <p className="mx-auto mt-5 max-w-lg text-lg text-white/80 dark:text-lt-muted">Drop in the sample invoices and watch them get read, checked and filed.</p>
              <Link href="/app" className="mt-9 inline-flex items-center gap-2 rounded-[10px] border-2 border-lt-edge bg-white px-7 py-3.5 text-[15px] font-semibold text-[#0B0F1A] shadow-hard transition-transform hover:-translate-y-0.5 dark:rounded-[12px] dark:border-transparent dark:bg-brand-gradient dark:text-white dark:shadow-glow">
                Open dashboard <ArrowRight size={16} />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t-2 border-lt-edge bg-lt-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-lt-muted">
          <Logo variant="light" />
          <span>© {new Date().getFullYear()} Bahi</span>
        </div>
      </footer>
    </main>
  );
}
