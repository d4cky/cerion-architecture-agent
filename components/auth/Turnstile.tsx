"use client";

import { useEffect, useRef } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

/** True only when a Turnstile site key is configured — lets callers stay a no-op otherwise. */
export const TURNSTILE_ENABLED = !!SITE_KEY;

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      reset: (id?: string) => void;
    };
  }
}

// Cloudflare Turnstile bot check. Renders nothing (and stays inert) when no site key is set,
// so login behaves exactly as before until you configure NEXT_PUBLIC_TURNSTILE_SITE_KEY +
// enable Captcha (Turnstile) in Supabase Auth settings with the matching secret.
export default function Turnstile({
  onVerify,
  theme = "auto",
  resetSignal = 0,
}: {
  onVerify: (token: string) => void;
  theme?: "auto" | "light" | "dark";
  /** Bump after each submit: a token is single-use, so a retry needs a fresh challenge. */
  resetSignal?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY || resetSignal === 0 || widgetId.current === null) return;
    onVerify("");
    window.turnstile?.reset(widgetId.current);
  }, [resetSignal, onVerify]);

  useEffect(() => {
    if (!SITE_KEY) return;
    const BASE = "https://challenges.cloudflare.com/turnstile/v0/api.js";

    function render() {
      if (window.turnstile && ref.current && widgetId.current === null) {
        widgetId.current = window.turnstile.render(ref.current, {
          sitekey: SITE_KEY,
          theme,
          callback: (t: string) => onVerify(t),
          "error-callback": () => onVerify(""),
          "expired-callback": () => onVerify(""),
        });
      }
    }

    if (window.turnstile) {
      render();
      return;
    }
    if (!document.querySelector(`script[src^="${BASE}"]`)) {
      const s = document.createElement("script");
      s.src = `${BASE}?render=explicit`;
      s.async = true;
      s.defer = true;
      document.head.appendChild(s);
    }
    const poll = setInterval(() => {
      if (window.turnstile) {
        clearInterval(poll);
        render();
      }
    }, 200);
    return () => clearInterval(poll);
  }, [onVerify, theme]);

  if (!SITE_KEY) return null;
  return <div ref={ref} className="flex justify-center" />;
}
