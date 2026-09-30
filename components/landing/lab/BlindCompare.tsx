"use client";

import { useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { DUSK_CANDIDATES } from "@/lib/landing/session";

/**
 * "Which would you send?" — the two candidates of a real compare run, unlabelled. Pick one, then see
 * the models behind them and which one Cerion's critic ranked first.
 */
// Fixed order (no randomness, so server and client render the same): the critic's pick is B.
const [WINNER, OTHER] = DUSK_CANDIDATES;
const OPTIONS = [
  { key: "A", render: OTHER },
  { key: "B", render: WINNER },
] as const;

export function BlindCompare() {
  const [pick, setPick] = useState<"A" | "B" | null>(null);
  const agreed = pick === "B";

  return (
    <div className="flex h-full flex-col">
      <div className="grid min-h-[200px] flex-1 grid-cols-2 gap-px bg-white/[0.06]">
        {OPTIONS.map(({ key, render }) => {
          const chosen = pick === key;
          const best = render.id === WINNER.id;
          return (
            <button
              key={key}
              type="button"
              disabled={pick !== null}
              onClick={() => setPick(key)}
              aria-label={`Option ${key}`}
              className={`group relative h-full min-h-[180px] overflow-hidden text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cerion-accent ${
                pick && !chosen ? "opacity-60" : ""
              }`}
            >
              <RenderImage id={render.id} alt={pick ? `${render.title} — ${render.modelLabel}` : `Option ${key}`} thumb lazy className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.03]" />
              <span className={`absolute left-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${chosen ? "bg-cerion-accent text-white" : "bg-black/60 text-white"}`}>
                {key}
              </span>
              {pick && (
                <span
                  className={`absolute inset-x-2 bottom-2 animate-fade-scale-in truncate rounded-md px-2 py-1 text-[11px] font-semibold ${
                    best ? "bg-emerald-600 text-white" : "bg-black/65 text-white/85"
                  }`}
                >
                  {render.modelLabel} · {render.qc === null ? "not ranked" : `QC ${render.qc.toFixed(2)} · critic's pick`}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex min-h-[3.25rem] items-center justify-between gap-3 px-5 py-3 text-xs sm:px-6" aria-live="polite">
        {pick === null ? (
          <span className="text-white/60">Same instruction, two models. Which would you send the client?</span>
        ) : (
          <>
            <span className={agreed ? "text-emerald-300" : "text-white/70"}>
              {agreed ? "You and the critic agree." : "The critic ranked the other one first — you can always overrule it."}
            </span>
            <button type="button" onClick={() => setPick(null)} className="shrink-0 font-medium text-white/70 underline-offset-4 hover:text-white hover:underline">
              Again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
