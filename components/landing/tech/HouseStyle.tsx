"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { imageFor } from "@/lib/landing/session";
import { prefersReducedMotion } from "@/components/landing/useSectionProgress";

/**
 * The house-style loop, played by hand: endorse renders (in the product, approving one or taking it
 * to 4K endorses it) until the studio has `needed`; the nightly job then assembles them — and only
 * them — into a dataset, trains a style model, and new drafts start from it. The thresholds and the
 * schedule are the product's (lib/flywheel/cohorts.ts, /api/cron/train-loras).
 */
const SOURCES = ["day", "golden", "dusk", "aerial", "blue-hour", "charred", "aerial-overcast"];
// Twelve tiles from the example project's renders, each framed differently, as a studio's recent work.
const TILES = Array.from({ length: 12 }, (_, i) => ({
  id: SOURCES[i % SOURCES.length],
  zoom: i < SOURCES.length ? 1 : 1.7,
  focus: ["50% 50%", "30% 45%", "70% 40%", "45% 60%", "60% 55%"][i % 5],
}));

const STEPS = [
  "03:00 — the nightly job finds a studio with enough endorsed renders",
  "Dataset assembled from those renders only — nobody else's",
  "Style model trained for this studio",
  "Ready — new drafts start from your look",
];

export function HouseStyle({ needed }: { needed: number }) {
  const [endorsed, setEndorsed] = useState<Set<number>>(() => new Set([0, 2, 5]));
  const [step, setStep] = useState(-1);
  const timers = useRef<number[]>([]);
  const full = endorsed.size >= needed;

  const stopTraining = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => stopTraining, []);

  // The night, compressed: each step of the job lights up in turn.
  const train = () => {
    stopTraining();
    if (prefersReducedMotion()) return setStep(STEPS.length - 1);
    setStep(0);
    timers.current = STEPS.slice(1).map((_, i) => window.setTimeout(() => setStep(i + 1), 900 * (i + 1)));
  };

  const toggle = (i: number) => {
    const next = new Set(endorsed);
    if (next.has(i)) next.delete(i);
    else if (next.size < needed) next.add(i);
    setEndorsed(next);
    if (next.size >= needed && endorsed.size < needed) train();
    if (next.size < needed) {
      stopTraining();
      setStep(-1);
    }
  };

  const reset = () => {
    stopTraining();
    setStep(-1);
    setEndorsed(new Set());
  };

  return (
    <div className="rounded-2xl bg-[#0e1115] p-5 ring-1 ring-white/[0.08] sm:p-6">
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {TILES.map((t, i) => {
          const on = endorsed.has(i);
          return (
            <button
              key={i}
              type="button"
              aria-pressed={on}
              aria-label={`Render ${i + 1}${on ? ", endorsed" : ""}`}
              onClick={() => toggle(i)}
              disabled={!on && full}
              className={`group relative aspect-[4/3] overflow-hidden rounded-md ring-1 transition-[box-shadow,opacity] ${
                on ? "ring-2 ring-cerion-accent" : "ring-white/10 hover:ring-white/30"
              } disabled:opacity-40`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized thumbnails shipped with the site */}
              <img
                src={imageFor({ id: t.id }).thumb}
                alt=""
                loading="lazy"
                decoding="async"
                className="absolute inset-0 h-full w-full object-cover"
                style={{ transform: `scale(${t.zoom})`, objectPosition: t.focus }}
              />
              {on && (
                <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-cerion-accent text-white">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex items-center gap-3">
        <span className="inline-flex gap-[3px]" aria-hidden>
          {Array.from({ length: needed }, (_, i) => (
            <span key={i} className={`h-2.5 w-2 rounded-[1px] transition-colors duration-300 ${i < endorsed.size ? "bg-cerion-accent" : "bg-white/15"}`} />
          ))}
        </span>
        <span className="text-sm tabular-nums text-white/70" aria-live="polite">
          {full ? `${needed} endorsed — training tonight` : `${endorsed.size} of ${needed} endorsed · tap renders you stand behind`}
        </span>
      </div>

      <ol className="mt-4 space-y-1.5">
        {STEPS.map((s, i) => (
          <li
            key={s}
            className={`flex items-center gap-2 text-[13px] transition-colors duration-300 ${i <= step ? "text-cerion-paper" : "text-white/30"}`}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${i < step || (i === step && i === STEPS.length - 1) ? "bg-emerald-400" : i === step ? "animate-pulse bg-cerion-accent" : "bg-white/20"}`} />
            {s}
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={reset}
        className="mt-4 text-xs font-medium text-white/50 underline-offset-4 hover:text-white/80 hover:underline"
      >
        Start over
      </button>
    </div>
  );
}
