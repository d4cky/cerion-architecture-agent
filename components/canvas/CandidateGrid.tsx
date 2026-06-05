"use client";

import { useState } from "react";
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
  onInspect,
}: {
  candidate: LiveCandidate;
  rank?: number;
  isBest: boolean;
  onInspect: (candidate: LiveCandidate) => void;
}) {
  const label = candidate.modelId.split("/").pop() ?? candidate.modelId;
  const hasScore = candidate.score !== undefined;
  const tone = hasScore ? scoreTone(candidate.score!) : null;

  return (
    <button
      type="button"
      onClick={() => onInspect(candidate)}
      className={`group relative aspect-square w-full animate-fade-scale-in overflow-hidden rounded-lg border bg-white text-left shadow-sm transition-shadow hover:shadow-md ${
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

      <span className="absolute right-1.5 bottom-7 rounded-full bg-black/55 px-2 py-0.5 text-[10px] text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
        inspect
      </span>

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
    </button>
  );
}

function CandidateInspector({
  candidate,
  onClose,
}: {
  candidate: LiveCandidate;
  onClose: () => void;
}) {
  const [scale, setScale] = useState(1);
  const label = candidate.modelId.split("/").pop() ?? candidate.modelId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-950 text-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
          <div>
            <p className="text-sm font-semibold">{label}</p>
            <p className="text-xs text-white/45">{candidate.prompt ?? "Generated candidate"}</p>
          </div>
          <div className="flex items-center gap-2">
            {candidate.score !== undefined && (
              <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-xs text-emerald-300">
                QC {candidate.score.toFixed(2)}
              </span>
            )}
            <a
              href={candidate.imageUrl}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/70 hover:bg-white/10"
            >
              Open
            </a>
            <button type="button" onClick={onClose} className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-neutral-950">
              Close
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-black p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={candidate.imageUrl}
            alt={label}
            className="max-h-[70vh] max-w-full object-contain transition-transform"
            style={{ transform: `scale(${scale})` }}
            draggable={false}
          />
        </div>

        <div className="flex items-center justify-center gap-2 border-t border-white/10 px-4 py-3">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
            className="h-9 rounded-lg border border-white/10 px-3 text-sm hover:bg-white/10"
          >
            -
          </button>
          <span className="w-16 text-center text-xs text-white/55">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(3, s + 0.25))}
            className="h-9 rounded-lg border border-white/10 px-3 text-sm hover:bg-white/10"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => setScale(1)}
            className="h-9 rounded-lg border border-white/10 px-3 text-xs text-white/70 hover:bg-white/10"
          >
            Fit
          </button>
        </div>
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
  const [inspected, setInspected] = useState<LiveCandidate | null>(null);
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
              key={c.id}
              candidate={c}
              rank={rankById.get(c.modelId)}
              isBest={isBest}
              onInspect={setInspected}
            />
          );
        })}
        {isGenerating &&
          Array.from({ length: emptySlots }).map((_, i) => <SkeletonSlot key={`skeleton-${i}`} />)}
      </div>
      {inspected && <CandidateInspector candidate={inspected} onClose={() => setInspected(null)} />}
    </div>
  );
}
