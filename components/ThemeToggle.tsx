"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

export function useThemeToggle() {
  const [dark, setDark] = useState(false);
  // Sync with the class set by the no-FOUC script (avoids hydration mismatch).
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  }
  return { dark, toggle };
}

/** Standalone labeled appearance toggle (used on the Account settings page). */
export default function ThemeToggle() {
  const { dark, toggle } = useThemeToggle();
  return (
    <button
      type="button"
      onClick={toggle}
      className="flex items-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800"
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      {dark ? "Switch to light" : "Switch to dark"}
    </button>
  );
}
