"use client";

import { useState } from "react";

/**
 * Get the link onto a bigger screen: the phone's share sheet (AirDrop, Zalo, Messenger, Mail…), or
 * the clipboard where there is no share sheet. The only client JavaScript on the phone pages.
 */
export function SendLink({ path = "/", className = "" }: { path?: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const link = new URL(path, window.location.origin).toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: "Cerion", text: "Open Cerion on a computer or tablet", url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
      window.location.href = `mailto:?subject=${encodeURIComponent("Cerion")}&body=${encodeURIComponent(link)}`;
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      aria-live="polite"
      className={`inline-flex h-11 shrink-0 items-center justify-center rounded-md bg-cerion-accent px-4 text-sm font-semibold text-white transition-colors active:bg-cerion-accent-dark ${className}`}
    >
      {copied ? "Link copied" : "Send me the link"}
    </button>
  );
}
