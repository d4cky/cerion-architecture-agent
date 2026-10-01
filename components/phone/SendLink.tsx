"use client";

import { useState } from "react";

/**
 * Get the link onto a bigger screen: the phone's share sheet (AirDrop, Zalo, Messenger, mail…),
 * or the clipboard where there is no share sheet, plus a plain mail-to-self. The only client
 * JavaScript on the phone pages.
 */
export function SendLink({ path = "/" }: { path?: string }) {
  const [note, setNote] = useState<string | null>(null);

  const url = () => new URL(path, window.location.origin).toString();

  async function share() {
    setNote(null);
    const link = url();
    try {
      if (navigator.share) {
        await navigator.share({ title: "Cerion", text: "Open Cerion on a computer or tablet", url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      setNote("Link copied. Paste it on your computer or tablet.");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
      setNote(`Open ${link} on your computer or tablet.`);
    }
  }

  function mail() {
    const link = url();
    window.location.href = `mailto:?subject=${encodeURIComponent("Cerion — open on my computer")}&body=${encodeURIComponent(link)}`;
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={share}
          className="inline-flex h-11 items-center rounded-md bg-cerion-accent px-5 text-sm font-semibold text-white transition-colors active:bg-cerion-accent-dark"
        >
          Send me the link
        </button>
        <button
          type="button"
          onClick={mail}
          className="inline-flex h-11 items-center rounded-md border border-white/15 px-4 text-sm font-medium text-cerion-paper active:bg-white/[0.06]"
        >
          Email it to myself
        </button>
      </div>
      <p className="mt-2 min-h-[1.25rem] text-xs text-white/50" aria-live="polite">
        {note}
      </p>
    </div>
  );
}
