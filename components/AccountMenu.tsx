"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Settings, Copy, Check, Moon, Sun, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useThemeToggle } from "@/components/ThemeToggle";
import { useUsageStatus } from "@/hooks/useUsageStatus";

export default function AccountMenu({ email, planLabel: fallbackPlanLabel, avatarUrl }: { email: string; planLabel: string; avatarUrl?: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const { dark, toggle } = useThemeToggle();
  const ref = useRef<HTMLDivElement>(null);

  const initial = email.trim().charAt(0).toUpperCase() || "?";
  // Same query as the header meter (deduped by React Query) — the operator-editable label wins.
  const { data: usage } = useUsageStatus();
  const planLabel = usage?.planLabel ?? fallbackPlanLabel;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function copyEmail() {
    await navigator.clipboard.writeText(email);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function signOut() {
    setSigningOut(true);
    await createClient().auth.signOut();
    // Drop every cached query (projects, usage…) so the next account on this device starts clean.
    queryClient.clear();
    router.push("/login");
    router.refresh();
  }

  const itemCls =
    "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-neutral-700 hover:bg-neutral-100 dark:text-neutral-200 dark:hover:bg-neutral-800";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Account"
        aria-expanded={open}
        className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-neutral-900 text-sm font-semibold text-white transition-transform hover:scale-105 active:scale-95 dark:bg-neutral-100 dark:text-neutral-900"
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          initial
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900">
          <div className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3 dark:border-neutral-800">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-neutral-900 text-sm font-semibold text-white dark:bg-neutral-100 dark:text-neutral-900">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                initial
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-neutral-800 dark:text-neutral-100">{email}</p>
              <span className="mt-0.5 inline-block rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-500 dark:bg-neutral-800 dark:text-neutral-300">{planLabel} plan</span>
            </div>
          </div>

          <div className="p-1.5">
            <Link href="/account" onClick={() => setOpen(false)} className={itemCls}>
              <Settings className="h-4 w-4 text-neutral-400" /> Account settings
            </Link>
            <button type="button" onClick={copyEmail} className={itemCls}>
              {copied ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4 text-neutral-400" />}
              {copied ? "Copied!" : "Copy email"}
            </button>
            <button type="button" onClick={toggle} className={itemCls}>
              {dark ? <Sun className="h-4 w-4 text-neutral-400" /> : <Moon className="h-4 w-4 text-neutral-400" />}
              {dark ? "Light mode" : "Dark mode"}
            </button>
          </div>

          <div className="border-t border-neutral-100 p-1.5 dark:border-neutral-800">
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 dark:hover:bg-red-950/40"
            >
              <LogOut className="h-4 w-4" /> {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
