"use client";

import { BrandThinking } from "@/components/ui/BrandThinking";
import { shortModelName } from "@/lib/ui/modelLabel";
import type { LiveCandidate, LoopStatus } from "@/lib/studio/generateLoopLogic";

/** Inline run status: which models are still working, or how many results landed. */
export function RunProgress({
  status,
  candidates,
}: {
  status: LoopStatus;
  candidates: LiveCandidate[];
}) {
  if (status !== "generating" && candidates.length === 0) return null;
  const pending = candidates.filter((c) => c.queueStatus && !c.imageUrl);
  const done = candidates.filter((c) => c.imageUrl);

  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2.5">
      <div className="flex items-center gap-2 text-xs text-neutral-600">
        {status === "generating" ? (
          <BrandThinking
            phrases={
              pending.length > 0
                ? [`${pending.map((c) => shortModelName(c.modelId)).join(", ")} running`]
                : ["Waiting for models", "Warming up the engine"]
            }
            className="text-sm text-cerion-ink"
          />
        ) : (
          done.length > 0 && (
            <span className="text-emerald-700">{done.length} result{done.length > 1 ? "s" : ""} ready</span>
          )
        )}
      </div>
    </div>
  );
}
