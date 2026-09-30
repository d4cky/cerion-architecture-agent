"use client";

import { useEffect } from "react";

/**
 * The public site and auth screens are drawn on the fixed dark "stage" palette, independent of the
 * app's light/dark preference. The app's global dark-mode layer (globals.css `.dark .bg-white`,
 * `.dark input`, …) would otherwise bleed into them, so these routes run without the `dark` class:
 * STAGE_THEME_SCRIPT strips it before first paint on a hard load; this component strips it on
 * client-side navigation and restores the user's real preference when they leave.
 */
export const STAGE_THEME_SCRIPT = `document.documentElement.classList.remove('dark')`;

export function StageTheme() {
  useEffect(() => {
    document.documentElement.classList.remove("dark");
    return () => {
      try {
        const t = localStorage.getItem("theme");
        const dark = t === "dark" || (!t && window.matchMedia("(prefers-color-scheme: dark)").matches);
        document.documentElement.classList.toggle("dark", dark);
      } catch {
        /* leave as-is */
      }
    };
  }, []);
  return null;
}
