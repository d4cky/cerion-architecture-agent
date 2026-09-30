"use client";

import { useState } from "react";
import Link from "next/link";
import type { UsageStatus } from "@/lib/usage/status";
import { usageCopy } from "@/lib/usage/status";

type RequestState = "idle" | "sending" | "sent" | "already" | "error";

/**
 * What the user sees when generation can't be admitted today, and what they can do about it:
 * wait for the reset (shown in their local time), raise their own limit if it's below the plan's
 * ceiling, or ask for more capacity (recorded for the operator in Cerion Hub).
 */
export function UsageLimitNotice({ status, compact = false }: { status: UsageStatus; compact?: boolean }) {
  const [request, setRequest] = useState<RequestState>("idle");
  const copy = usageCopy(status);
  const tone =
    status.state === "global_paused"
      ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100"
      : "border-cerion-accent/30 bg-cerion-accent/[0.06] text-cerion-ink dark:text-neutral-100";

  async function requestMore() {
    setRequest("sending");
    try {
      const res = await fetch("/api/usage/request-more", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { alreadyRequested?: boolean };
      setRequest(body.alreadyRequested ? "already" : "sent");
    } catch {
      setRequest("error");
    }
  }

  return (
    <div role="status" className={`rounded-xl border px-3.5 py-3 text-sm ${tone}`}>
      <p className="font-semibold">{copy.headline}</p>
      <p className={`mt-0.5 text-xs opacity-80 ${compact ? "line-clamp-2" : ""}`}>{copy.detail}</p>
      {copy.action && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {copy.action.kind === "raise_limit" && (
            <Link
              href="/account#usage"
              className="inline-flex min-h-[36px] items-center rounded-lg bg-cerion-ink px-3 text-xs font-semibold text-white transition-colors hover:bg-cerion-ink-soft dark:bg-neutral-100 dark:text-neutral-900"
            >
              {copy.action.label}
            </Link>
          )}
          {copy.action.kind === "request_more" &&
            (request === "sent" || request === "already" ? (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                {request === "sent" ? "Request sent — we'll be in touch." : "Already requested today — we're on it."}
              </span>
            ) : (
              <button
                type="button"
                onClick={requestMore}
                disabled={request === "sending"}
                className="inline-flex min-h-[36px] items-center rounded-lg bg-cerion-ink px-3 text-xs font-semibold text-white transition-colors hover:bg-cerion-ink-soft disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900"
              >
                {request === "sending" ? "Sending…" : copy.action.label}
              </button>
            ))}
          {copy.action.kind === "cheaper_model" && <span className="text-xs opacity-75">{copy.action.label}</span>}
          {request === "error" && <span className="text-xs text-red-700">Couldn&apos;t send — try again.</span>}
        </div>
      )}
    </div>
  );
}
