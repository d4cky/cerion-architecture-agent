"use client";

import { useEffect } from "react";

/**
 * Auth screens (login / sign-up) render in light mode only, regardless of the saved theme,
 * so the entry point is consistent for everyone. On a hard load an inline script in the auth
 * layout strips `dark` before paint (no flash); this restores the user's real preference when
 * they leave the auth pages via client-side navigation.
 */
export function ForceLightTheme() {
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
