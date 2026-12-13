import Link from "next/link";
import {
  ArrowRight, Calculator, CheckCircle2, FileScan, Inbox, Keyboard, MailOpen, ScanLine, Server, ShieldCheck,
  Sparkles, TableProperties,
} from "lucide-react";
import { Faq } from "@/components/landing/Faq";
import { HeroScene, Reveal, ScrollTiltShowcase, TiltCard } from "@/components/landing/Effects";
import { Logo } from "@/components/Logo";

const FEATURES = [
  {
    icon: FileScan, tone: "text-primary bg-primary-soft border-primary/30",
    title: "Reads any GST invoice",
    body: "Vendor, GSTIN, line items with HSN, CGST/SGST/IGST and totals. Digital PDFs and scanned copies.",
    chips: ["GSTIN", "HSN", "IGST", "Scans"],
  },
  {
    icon: Calculator, tone: "text-ok bg-ok-bg border-ok/30",
    title: "Checks every single number",
    body: "Plain arithmetic re-checks what the AI read: line math, totals, GST type by state, GSTIN checksum, duplicates.",
    chips: ["Line math", "Totals", "Place of supply"],
  },
  {
    icon: Keyboard, tone: "text-[#A78BFA] bg-[#1E1A3D] border-[#A78BFA]/30",
    title: "A review desk that's fast",
    body: "Original page beside the extracted data, problems in red, fix and re-check instantly, approve with one key.",
    chips: ["Shortcuts", "Excel export", "Email intake"],
  },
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

export default function Landing() {
  return (
    <main className="relative overflow-x-hidden">
      {/* Ambient background */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[900px] grid-bg" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[640px] w-[1100px] -translate-x-1/2 rounded-full bg-primary-glow/20 blur-[140px]" />
      <div className="pointer-events-none absolute right-[-200px] top-[300px] h-[500px] w-[500px] rounded-full bg-primary-2/15 blur-[120px]" />

      {/* Nav */}
      <header className="sticky top-4 z-50 mx-auto mt-4 max-w-6xl px-4">
        <div className="glass flex items-center justify-between rounded-2xl px-4 py-3 shadow-card">
          <Logo />
          <nav className="hidden items-center gap-1 rounded-xl border border-border bg-bg-2/70 p-1 text-sm font-semibold text-fg-muted md:flex">
            {[["Features", "#features"], ["How it works", "#how"], ["Checks", "#checks"], ["FAQ", "#faq"]].map(([l, h]) => (
              <a key={h} href={h} className="rounded-lg px-3.5 py-1.5 transition-colors hover:bg-surface-2 hover:text-fg">{l}</a>
            ))}
          </nav>
          <Link href="/app" className="btn">Open dashboard <ArrowRight size={15} /></Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative mx-auto grid max-w-6xl items-center gap-6 px-6 pb-16 pt-16 lg:grid-cols-[1fr_1.05fr]">
        <div className="relative z-10">
          <Reveal>
            <span className="pill"><Sparkles size={13} /> AI reads it. Arithmetic checks it.</span>
          </Reveal>
          <Reveal delay={0.08}>
            <h1 className="mt-6 font-display text-[48px] font-extrabold leading-[1.04] tracking-[-0.03em] sm:text-[62px]">
              Invoices in.
              <br />
              <span className="text-gradient whitespace-nowrap">Clean books out.</span>
            </h1>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="mt-4 font-display text-lg font-bold tracking-[0.12em] text-primary">Read. Check. File.</p>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-fg-muted">
              Bahi reads every GST invoice you receive, verifies each number with real rules, and files the clean ones.
              You only look at the few that don&apos;t add up.
            </p>
          </Reveal>
          <Reveal delay={0.24}>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/app" className="btn px-6 py-3.5 text-[15px]">Try it with sample invoices <ArrowRight size={16} /></Link>
              <a href="#how" className="btn-ghost px-6 py-3.5 text-[15px]">See how it works</a>
            </div>
          </Reveal>
          <Reveal delay={0.32}>
            <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-muted">
              {[[Server, "Runs on your own server"], [CheckCircle2, "10 automatic checks"], [MailOpen, "Email intake"]].map(([Icon, t]) => {
                const I = Icon as typeof Server;
                return <li key={t as string} className="flex items-center gap-2"><I size={15} className="text-primary" />{t as string}</li>;
              })}
            </ul>
          </Reveal>
        </div>
        <div className="relative h-[480px] sm:h-[560px]">
          <HeroScene />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="relative mx-auto max-w-6xl px-6 py-24">
        <Reveal className="text-center">
          <span className="pill">Built for Indian businesses</span>
          <h2 className="mx-auto mt-5 max-w-3xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            For <span className="text-gradient">accountants, distributors and shops</span> drowning in PDFs
          </h2>
          <div className="mx-auto mt-6 h-1 w-28 rounded-full bg-brand-gradient" />
          <p className="mx-auto mt-6 max-w-2xl text-lg text-fg-muted">
            Stop typing invoice details into Excel or Tally by hand. Let the boring part run itself, with a person in charge.
          </p>
        </Reveal>
        <div className="mt-14 grid gap-5 md:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 0.1}>
              <TiltCard className="p-7">
                <span className={"grid h-12 w-12 place-items-center rounded-[14px] border " + f.tone}>
                  <f.icon size={22} strokeWidth={1.8} />
                </span>
                <h3 className="mt-6 font-display text-xl font-extrabold">{f.title}</h3>
                <p className="mt-3 leading-relaxed text-fg-muted">{f.body}</p>
                <div className="mt-6 flex flex-wrap gap-2">
                  {f.chips.map((c) => (
                    <span key={c} className="rounded-full border border-border-strong bg-bg-2 px-3 py-1 text-xs font-semibold text-fg-muted">{c}</span>
                  ))}
                </div>
              </TiltCard>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Showcase */}
      <section className="relative mx-auto max-w-6xl px-6 pb-24 pt-4">
        <Reveal className="mb-12 text-center">
          <span className="pill">The review desk</span>
          <h2 className="mx-auto mt-5 max-w-2xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            The invoice on the left. <span className="text-gradient">The facts on the right.</span>
          </h2>
        </Reveal>
        <ScrollTiltShowcase src="/screenshot-review.png" alt="Bahi review screen: the original invoice beside the extracted data and its checks" />
      </section>

      {/* How it works */}
      <section id="how" className="relative mx-auto max-w-6xl px-6 py-24">
        <Reveal className="text-center">
          <span className="pill">How it works</span>
          <h2 className="mt-5 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">A clerk who never sleeps</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-fg-muted">and asks for help when unsure.</p>
        </Reveal>
        <div className="relative mt-16 grid gap-6 md:grid-cols-4">
          <div className="absolute left-[12%] right-[12%] top-8 hidden h-px bg-gradient-to-r from-transparent via-primary/60 to-transparent md:block" />
          {STEPS.map((s, i) => (
            <Reveal key={s.title} delay={i * 0.12} className="relative text-center">
              <div className="relative mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-primary/40 bg-surface shadow-glow">
                <s.icon size={24} className="text-primary" strokeWidth={1.8} />
                <span className="num absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-brand-gradient text-[11px] font-bold text-white">{i + 1}</span>
              </div>
              <h3 className="mt-5 font-display text-xl font-extrabold">{s.title}</h3>
              <p className="mx-auto mt-2 max-w-[220px] text-fg-muted">{s.body}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* Checks */}
      <section id="checks" className="relative mx-auto max-w-6xl px-6 py-24">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.35fr]">
          <Reveal>
            <span className="pill">The checks</span>
            <h2 className="mt-5 font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              AI reads. <span className="text-gradient">Arithmetic decides.</span>
            </h2>
            <p className="mt-5 text-lg leading-relaxed text-fg-muted">
              Language models are great readers and unreliable calculators. So every value is re-checked by ordinary
              code. It catches the model&apos;s misreads, and the vendor&apos;s own mistakes too.
            </p>
          </Reveal>
          <div className="grid gap-3 sm:grid-cols-2">
            {CHECKS.map(([name, example], i) => (
              <Reveal key={name} delay={i * 0.06}>
                <div className="h-full rounded-lg border border-border bg-surface/70 p-5 transition-colors hover:border-bad/40">
                  <p className="flex items-center gap-2 text-sm font-bold"><span className="h-2 w-2 rounded-full bg-bad" />{name}</p>
                  <p className="num mt-3 text-[13px] leading-relaxed text-bad/90">{example}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative mx-auto max-w-4xl px-6 py-24">
        <Reveal className="mb-10 text-center">
          <span className="pill">FAQ</span>
          <h2 className="mt-5 font-display text-4xl font-extrabold tracking-tight">Questions people ask</h2>
        </Reveal>
        <Reveal><Faq /></Reveal>
      </section>

      {/* CTA */}
      <section className="relative mx-auto max-w-6xl px-6 pb-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-xl border border-primary/30 bg-gradient-to-br from-[#12214A] via-[#0F1729] to-[#1B1540] px-8 py-16 text-center">
            <div className="absolute inset-0 grid-bg opacity-60" />
            <div className="absolute -top-24 left-1/2 h-72 w-[600px] -translate-x-1/2 rounded-full bg-primary-glow/30 blur-[100px]" />
            <div className="relative">
              <h2 className="mx-auto max-w-2xl font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
                Your books, <span className="text-gradient">without the typing.</span>
              </h2>
              <p className="mx-auto mt-4 max-w-lg text-lg text-fg-muted">Drop in the sample invoices and watch them get read, checked and filed.</p>
              <Link href="/app" className="btn mt-9 px-7 py-3.5 text-[15px]">Open dashboard <ArrowRight size={16} /></Link>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-sm text-fg-subtle">
          <Logo />
          <span>Built with FastAPI, Next.js, three.js and Claude.</span>
        </div>
      </footer>
    </main>
  );
}
