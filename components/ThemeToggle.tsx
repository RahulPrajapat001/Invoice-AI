"use client";
/**
 * Light / dark theme switch.
 *
 * How it works: the whole design uses CSS variables (app/globals.css). Adding the
 * class "dark" to <html> swaps every variable at once, so the landing page, the
 * dashboard and all app screens change together. The choice is saved in
 * localStorage; a tiny script in app/layout.tsx applies it before the first
 * paint, so the page never flashes the wrong theme.
 */
import clsx from "clsx";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export const THEME_KEY = "bahi-theme";
export type Theme = "light" | "dark";

/** Runs in <head> before React loads. Default is the white theme. */
export const themeInitScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t==="dark"){document.documentElement.classList.add("dark")}}catch(e){}})();`;

export function setTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.add("theme-transition");
  root.classList.toggle("dark", theme === "dark");
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  window.dispatchEvent(new CustomEvent("bahi-theme", { detail: theme }));
  window.setTimeout(() => root.classList.remove("theme-transition"), 400);
}

export function useTheme(): Theme {
  const [theme, set] = useState<Theme>("light");
  useEffect(() => {
    set(document.documentElement.classList.contains("dark") ? "dark" : "light");
    const on = (e: Event) => set((e as CustomEvent<Theme>).detail);
    window.addEventListener("bahi-theme", on);
    return () => window.removeEventListener("bahi-theme", on);
  }, []);
  return theme;
}

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      title={dark ? "Light theme" : "Dark theme"}
      data-testid="theme-toggle"
      className={clsx(
        "relative inline-flex h-9 w-[68px] shrink-0 items-center rounded-full border-2 border-lt-edge bg-lt-card p-1 transition-colors",
        "dark:border dark:border-lt-edge dark:bg-lt-panel",
        className,
      )}
    >
      <Sun size={14} className="absolute left-2 text-lt-lime" strokeWidth={2.4} />
      <Moon size={14} className="absolute right-2 text-lt-subtle" strokeWidth={2.4} />
      <motion.span
        layout
        transition={{ type: "spring", stiffness: 500, damping: 32 }}
        className={clsx(
          "relative z-10 grid h-6 w-6 place-items-center rounded-full border-2 border-lt-edge shadow-hard",
          dark ? "ml-auto bg-brand-gradient dark:border-transparent" : "bg-lt-blue",
        )}
      >
        {dark ? <Moon size={12} className="text-white" strokeWidth={2.6} /> : <Sun size={12} className="text-white" strokeWidth={2.6} />}
      </motion.span>
    </button>
  );
}
