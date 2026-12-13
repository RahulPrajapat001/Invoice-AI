import type { Config } from "tailwindcss";

/**
 * Design system. Every colour is a CSS variable (defined in app/globals.css):
 *   :root   = white theme (paper, ink, electric blue, lime)
 *   .dark   = dark theme (near-black, emerald, gold)
 * The theme toggle just adds/removes the "dark" class on <html>.
 */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // App tokens
        bg: { DEFAULT: v("bg"), 2: v("bg-2") },
        surface: { DEFAULT: v("surface"), 2: v("surface-2"), 3: v("surface-3") },
        border: { DEFAULT: v("border"), strong: v("border-strong") },
        fg: { DEFAULT: v("fg"), muted: v("fg-muted"), subtle: v("fg-subtle") },
        primary: { DEFAULT: v("primary"), 2: v("primary-2"), soft: v("primary-soft"), glow: v("primary-glow") },
        ok: { DEFAULT: v("ok"), bg: v("ok-bg") },
        bad: { DEFAULT: v("bad"), bg: v("bad-bg") },
        warn: { DEFAULT: v("warn"), bg: v("warn-bg") },
        info: { DEFAULT: v("info"), bg: v("info-bg") },
        // Brand tokens used by the landing page and illustrations
        lt: {
          bg: v("lt-bg"), panel: v("lt-panel"), card: v("lt-card"), ink: v("lt-ink"), edge: v("lt-edge"),
          muted: v("lt-muted"), subtle: v("lt-subtle"), line: v("lt-line"),
          blue: v("lt-blue"), bluehover: v("lt-bluehover"), bluesoft: v("lt-bluesoft"),
          lime: v("lt-lime"), limesoft: v("lt-limesoft"), limeink: v("lt-limeink"), limeedge: v("lt-limeedge"),
          red: v("lt-red"), redsoft: v("lt-redsoft"),
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans Variable"', "var(--font-geist-sans)", "sans-serif"],
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: { DEFAULT: "10px", md: "10px", lg: "16px", xl: "22px" },
      boxShadow: {
        card: "var(--sh-card)",
        glow: "var(--sh-glow)",
        hard: "var(--sh-hard)",
        "hard-md": "var(--sh-hard-md)",
        "hard-lg": "var(--sh-hard-lg)",
      },
      backgroundImage: {
        "brand-gradient": "var(--brand-gradient)",
      },
    },
  },
  plugins: [],
};
export default config;
