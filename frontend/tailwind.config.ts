import type { Config } from "tailwindcss";

/**
 * Design system: deep navy surfaces, electric-blue primary, violet accent,
 * and clear status colours. Change a value here and the whole app follows.
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: { DEFAULT: "#060A14", 2: "#0A1020" },
        surface: { DEFAULT: "#0F1729", 2: "#141E36", 3: "#1A2644" },
        border: { DEFAULT: "#1C2742", strong: "#2B3B62" },
        fg: { DEFAULT: "#E7ECF8", muted: "#9AA6C3", subtle: "#5F6B88" },
        primary: { DEFAULT: "#5B8CFF", 2: "#7C6CFF", soft: "#14204A", glow: "#3B6BFF" },
        ok: { DEFAULT: "#34D399", bg: "#0B2A22" },
        bad: { DEFAULT: "#F87171", bg: "#2D1418" },
        warn: { DEFAULT: "#FBBF24", bg: "#2A200C" },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans Variable"', "var(--font-geist-sans)", "sans-serif"],
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      borderRadius: { DEFAULT: "10px", md: "10px", lg: "16px", xl: "22px" },
      boxShadow: {
        card: "0 1px 0 rgba(255,255,255,0.04) inset, 0 20px 50px -20px rgba(0,0,0,0.6)",
        glow: "0 0 0 1px rgba(91,140,255,0.35), 0 10px 40px -10px rgba(59,107,255,0.55)",
      },
      backgroundImage: {
        "brand-gradient": "linear-gradient(100deg, #5B8CFF 0%, #7C6CFF 55%, #A78BFA 100%)",
      },
    },
  },
  plugins: [],
};
export default config;
