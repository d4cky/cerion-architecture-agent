"use client";

import type { LiveCandidate } from "@/hooks/useGenerateLoop";

const SLOT_COUNT = 3;

function SkeletonSlot() {
  return (
    <div className="aspect-square w-full overflow-hidden rounded-lg border border-dashed border-neutral-200 bg-neutral-100">
      <div className="h-full w-full animate-pulse bg-gradient-to-br from-neutral-100 via-neutral-200/60 to-neutral-100" />
    </div>
  );
}

function CandidateCard({
  candidate,
  isBest,
  showBestBadge,
}: {
  candidate: LiveCandidate;
  isBest: boolean;
  showBestBadge: boolean;
}) {
  const label = candidate.modelId.split("/").pop() ?? candidate.modelId;

  return (
    <div
      className="relative aspect-square w-full animate-fade-scale-in overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={candidate.imageUrl} alt={label} className="h-full w-full object-cover" />

      {showBestBadge && (
        <span className="absolute left-1.5 top-1.5 animate-badge-pop rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">
          ✓ best match
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/50 to-transparent px-1.5 pb-1 pt-4 text-[10px] text-white">
        <span className="truncate opacity-90">{label}</span>
        {candidate.score !== undefined && (
          <span className={isBest ? "font-semibold text-emerald-300" : "text-white/80"}>
            {candidate.score.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}

// Live parallel candidates: skeletons while waiting, fade-in as each lands, QC pill on winner.
export function CandidateGrid({
  candidates,
  isGenerating = false,
}: {
  candidates: LiveCandidate[];
  isGenerating?: boolean;
}) {
  if (candidates.length === 0 && !isGenerating) return null;

  const scored = candidates.some((c) => c.score !== undefined);
  const best = Math.max(...candidates.map((c) => c.score ?? -1), -1);
  const slots = Math.max(SLOT_COUNT, candidates.length);
  const emptySlots = Math.max(0, slots - candidates.length);

  return (
    <div>
      <p className="mb-2 text-xs font-medium text-neutral-500">
        {isGenerating && candidates.length === 0 ? "Preparing options…" : "Options"}
      </p>
      <div className="grid grid-cols-3 gap-2">
        {candidates.map((c) => {
          const isBest = scored && c.score === best && best >= 0;
          return (
            <CandidateCard
              key={c.modelId}
              candidate={c}
              isBest={!!isBest}
              showBestBadge={!!isBest}
            />
          );
        })}
        {isGenerating &&
          Array.from({ length: emptySlots }).map((_, i) => (
            <SkeletonSlot key={`skeleton-${i}`} />
          ))}
      </div>
    </div>
  );
}
