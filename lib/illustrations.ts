/**
 * Illustration slots: ONE place to control every illustration on the site.
 *
 * Each slot shows the built-in SVG drawing by default. To use your own art
 * (from a designer, Figma, etc.), put the file in /public/illustrations/ and
 * set `src`, e.g.  src: "/illustrations/my-hero.png"
 *
 * To see every slot as an empty placeholder frame (with its size), open any
 * page with ?placeholders=1 , or set NEXT_PUBLIC_ILLUSTRATION_PLACEHOLDERS=1.
 * All slots and downloads: /illustrations
 */
export type IllustrationName =
  | "hero" | "read" | "check" | "match" | "ledger"
  | "emptyInbox" | "emptyVendors" | "emptyRecon" | "emptyAsk";

export interface SlotConfig {
  label: string;
  where: string;
  width: number;  // design size in px (keep this aspect ratio for replacements)
  height: number;
  src: string | null; // your own image; null = built-in drawing
}

export const ILLUSTRATIONS: Record<IllustrationName, SlotConfig> = {
  hero: { label: "Hero: verified invoice", where: "Landing › hero (right side)", width: 560, height: 470, src: null },
  read: { label: "Reads any GST invoice", where: "Landing › features card 1", width: 400, height: 300, src: null },
  check: { label: "Checks every number", where: "Landing › features card 2", width: 400, height: 300, src: null },
  ledger: { label: "Filed to Tally, ask anything", where: "Landing › features card 3", width: 400, height: 300, src: null },
  match: { label: "GSTR-2B match", where: "Landing › GST work section", width: 440, height: 300, src: null },
  emptyInbox: { label: "Empty inbox", where: "App › Inbox when there are no invoices", width: 240, height: 170, src: null },
  emptyVendors: { label: "No vendors", where: "App › Vendors when empty", width: 240, height: 170, src: null },
  emptyRecon: { label: "Before GSTR-2B upload", where: "App › GSTR-2B match before the first upload", width: 240, height: 170, src: null },
  emptyAsk: { label: "Ask your books", where: "App › Ask, before the first question", width: 240, height: 170, src: null },
};
