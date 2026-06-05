"use client";

import type { LoopError, LoopStatus } from "@/hooks/useGenerateLoop";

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

  const copy: Record<LoopError, { title: string; body: string }> = {
    all_models_failed: {
      title: "Generation did not complete",
      body: "Every model returned an error. Check the browser console, confirm FAL_KEY and the fal proxy allowlist, then try again.",
    },
    fal_balance: {
      title: "fal.ai credits exhausted",
      body: "Your fal account is locked until you add billing credits at fal.ai/dashboard/billing. This is not caused by your prompt wording.",
    },
    model_timeout: {
      title: "Model took too long",
      body: "Nano Banana stayed queued too long on fal.ai, so the run was stopped. Try Seedream for a faster draft, or retry Nano with a simpler prompt/aspect ratio.",
    },
    qc_unavailable: {
      title: "QC service unavailable",
      body: "The QC backend could not authenticate or the Google project does not have the required API enabled. Set a Gemini Developer API key or enable the Vertex/Agent Platform API, then retry.",
    },
    save_failed: {
      title: "Couldn't save this version",
      body: "Your render may have finished, but we couldn't store it. Check your connection and retry.",
    },
    resolution_exceeded: {
      title: "Final resolution needs a paid plan",
      body: "Draft quality is still available — approve this version or keep revising at draft.",
    },
    daily_cap: {
      title: "Daily spend limit reached",
      body: "You've hit today's spend cap. It resets at midnight UTC — raise DAILY_SPEND_CAP_USD in your server env to continue now.",
    },
    unknown: {
      title: "Something went wrong",
      body: "If you've been generating quickly, you may be rate-limited — wait a minute, then try again.",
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
