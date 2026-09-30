"use client";

import type { LoopError, LoopStatus } from "@/hooks/useGenerateLoop";
import { useUsageStatus } from "@/hooks/useUsageStatus";
import { UsageLimitNotice } from "@/components/usage/UsageLimitNotice";

/** A budget refusal shows the live usage state and its next action, not a canned message. */
function DailyCapAlert() {
  const { data } = useUsageStatus();
  if (data && data.state !== "ok" && data.state !== "uncapped") return <UsageLimitNotice status={data} />;
  return (
    <div className="rounded-lg border border-red-200 bg-red-50/80 px-3 py-2.5 text-sm text-red-900">
      <p className="font-medium">That render doesn&apos;t fit today&apos;s budget</p>
      <p className="mt-0.5 text-xs text-red-800/90">
        A single-model render costs less — or check the usage meter at the top for what&apos;s left.
      </p>
    </div>
  );
}

export function GenerationAlerts({
  status,
  error,
  onRetry,
}: {
  status: LoopStatus;
  error: LoopError | null;
  onRetry?: () => void;
}) {
  if (status !== "error" || !error) return null;
  if (error === "daily_cap") return <DailyCapAlert />;

  const copy: Record<LoopError, { title: string; body: string }> = {
    all_models_failed: {
      title: "Generation didn't complete",
      body: "The render service returned an error. This is usually temporary — please try again in a moment.",
    },
    engine_unavailable: {
      title: "Rendering is temporarily unavailable",
      body: "The render engine is busy or paused for maintenance. Please try again shortly — this isn't caused by your prompt.",
    },
    content_blocked: {
      title: "That request was blocked",
      body: "The model's safety filter declined this prompt or image. Rephrase the instruction and try again.",
    },
    model_timeout: {
      title: "That render took too long",
      body: "The model stayed queued too long and the run was stopped. Try a faster draft, or retry with a simpler prompt or aspect ratio.",
    },
    qc_unavailable: {
      title: "Quality check is temporarily unavailable",
      body: "We couldn't score this render right now, so it's shown as an unscored draft. You can still approve it, or retry in a moment.",
    },
    save_failed: {
      title: "Couldn't save this version",
      body: "Your render may have finished, but we couldn't store it. Check your connection and try again.",
    },
    resolution_exceeded: {
      title: "Final resolution needs a paid plan",
      body: "Draft quality is still available — approve this version or keep revising at draft.",
    },
    daily_cap: {
      title: "Daily limit reached",
      body: "You've reached today's generation limit. It resets at midnight UTC. You can raise your own limit in Account → Usage if your plan allows.",
    },
    unknown: {
      title: "Something went wrong",
      body: "If you've been generating quickly, you may be going too fast — wait a minute, then try again.",
    },
  };

  const { title, body } = copy[error];

  return (
    <div className="rounded-lg border border-red-200 bg-red-50/80 px-3 py-2.5 text-sm text-red-900">
      <p className="font-medium">{title}</p>
      <p className="mt-0.5 text-xs text-red-800/90">{body}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 min-h-[44px] rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 transition-colors hover:bg-red-50 active:scale-[0.98]"
        >
          Try again
        </button>
      )}
    </div>
  );
}

export function QcSoftBanner({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <div className="rounded-lg border border-amber-200/80 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
      <p className="font-medium">Close, but not a full match</p>
      <p className="mt-0.5 text-amber-800/90">
        QC did not fully pass — refine your wording and generate again. You can still approve if you like it.
      </p>
    </div>
  );
}
