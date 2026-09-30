"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const POLL_MS = 20_000;

/**
 * Re-runs the waitlist page's server check every 20s while the tab is visible (and on return to
 * the tab). The page redirects to the studio as soon as an operator approves the account in
 * Cerion Hub — the server stays the only judge of access.
 */
export function WaitlistWatcher() {
  const router = useRouter();
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== "visible") return;
      router.refresh();
      setCheckedAt(new Date());
    };
    const id = window.setInterval(check, POLL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);

  return (
    <span className="flex items-center gap-2 text-cerion-paper" title={checkedAt ? `Last checked ${checkedAt.toLocaleTimeString()}` : undefined}>
      <span className="relative flex h-2 w-2" aria-hidden>
        <span className="absolute inline-flex h-full w-full animate-ping rounded-[1px] bg-amber-400 opacity-60 motion-reduce:animate-none" />
        <span className="relative inline-flex h-2 w-2 rounded-[1px] bg-amber-400" />
      </span>
      Awaiting approval
    </span>
  );
}
