"use client";

import type { LiveCandidate } from "@/hooks/useGenerateLoop";

const SLOT_COUNT = 3;

// Pick a color band for a QC score so quality is readable at a glance.
function scoreTone(score: number): { text: string; dot: string; label: string } {
  if (score >= 0.75) return { text: "text-emerald-300", dot: "bg-emerald-400", label: "strong" };
  if (score >= 0.5) return { text: "text-amber-300", dot: "bg-amber-400", label: "fair" };
  return { text: "text-red-300", dot: "bg-red-400", label: "weak" };
}

function SkeletonSlot() {
  return (
    <div className="aspect-square w-full overflow-hidden rounded-lg border border-dashed border-neutral-200 bg-neutral-100">
      <div className="h-full w-full animate-pulse bg-gradient-to-br from-neutral-100 via-neutral-200/60 to-neutral-100" />
    </div>
  );
}

function CandidateCard({
  candidate,
  rank,
  isBest,
}: {
  candidate: LiveCandidate;
  rank?: number;
  isBest: boolean;
}) {
  const label = candidate.modelId.split("/").pop() ?? candidate.modelId;
  const hasScore = candidate.score !== undefined;
  const tone = hasScore ? scoreTone(candidate.score!) : null;

  return (
    <div
      className={`group relative aspect-square w-full animate-fade-scale-in overflow-hidden rounded-lg border bg-white shadow-sm transition-shadow hover:shadow-md ${
        isBest ? "border-emerald-400 ring-1 ring-emerald-300" : "border-neutral-200"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={candidate.imageUrl}
        alt={label}
        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />

      {/* Rank chip (top-left) */}
      {rank !== undefined && (
        <span className="absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-black/60 px-1 text-[10px] font-semibold text-white backdrop-blur-sm">
          {rank}
        </span>
      )}

      {/* Best-match pill (top-right) */}
      {isBest && (
        <span className="absolute right-1.5 top-1.5 animate-badge-pop rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">
          ✓ best match
        </span>
      )}

      {/* Footer: model + score */}
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-5 text-[10px] text-white">
        <span className="truncate opacity-90">{label}</span>
        {hasScore && tone && (
          <span className={`flex items-center gap-1 font-medium ${isBest ? "text-emerald-300" : tone.text}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {candidate.score!.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}

// Live parallel candidates: skeletons while waiting, fade-in as each lands, ranked QC scores.
export function CandidateGrid({
  candidates,
  isGenerating = false,
}: {
  candidates: LiveCandidate[];
  isGenerating?: boolean;
}) {
  if (candidates.length === 0 && !isGenerating) return null;

  const scored = candidates.filter((c) => c.score !== undefined);
  const best = Math.max(...candidates.map((c) => c.score ?? -1), -1);

  // Rank scored candidates highest-first so badges line up with the numbers.
  const rankById = new Map<string, number>();
  [...scored]
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .forEach((c, i) => rankById.set(c.modelId, i + 1));

  const slots = Math.max(SLOT_COUNT, candidates.length);
  const emptySlots = Math.max(0, slots - candidates.length);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-medium text-neutral-500">
          {isGenerating && candidates.length === 0 ? "Preparing options…" : "Options"}
        </p>
        {candidates.length > 0 && (
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-500">
            {scored.length}/{candidates.length} scored
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {candidates.map((c) => {
          const isBest = c.score !== undefined && c.score === best && best >= 0;
          return (
            <CandidateCard
              key={c.modelId}
              candidate={c}
              rank={rankById.get(c.modelId)}
              isBest={isBest}
            />
          );
        })}
        {isGenerating &&
          Array.from({ length: emptySlots }).map((_, i) => <SkeletonSlot key={`skeleton-${i}`} />)}
      </div>
    </div>
  );
}
