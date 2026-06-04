"use client";

import type { LiveCandidate } from "@/hooks/useGenerateLoop";

// Live view of parallel candidates: images appear as they land, QC score badges follow.
export function CandidateGrid({ candidates }: { candidates: LiveCandidate[] }) {
  if (candidates.length === 0) return null;
  const best = Math.max(...candidates.map((c) => c.score ?? -1));
  return (
    <div>
      <p className="mb-1 text-xs text-neutral-500">Options</p>
      <div className="grid grid-cols-3 gap-2">
        {candidates.map((c) => (
          <div key={c.modelId} className="relative overflow-hidden rounded border border-neutral-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.imageUrl} alt={c.modelId} className="aspect-square w-full object-cover" />
            <div className="flex items-center justify-between px-1 py-0.5 text-[10px]">
              <span className="truncate">{c.modelId.split("/").pop()}</span>
              {c.score !== undefined && (
                <span className={c.score === best ? "font-semibold text-green-600" : "text-neutral-500"}>
                  {c.score === best ? "✓ " : ""}
                  {c.score.toFixed(2)}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
