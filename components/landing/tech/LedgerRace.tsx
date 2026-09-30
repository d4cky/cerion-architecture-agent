"use client";

import { useEffect, useRef, useState } from "react";
import { RACE, race } from "@/lib/landing/tech";
import { useInView } from "@/components/landing/useInView";
import { prefersReducedMotion } from "@/components/landing/useSectionProgress";

type Mode = "checkThenWrite" | "atomic";
const usd = (n: number) => `$${n.toFixed(2)}`;

/**
 * Twenty clicks against one budget, replayed. "Check, then write" is how spend used to be checked
 * (every request reads the same starting total); "reserve atomically" is spend_reserve. The atomic
 * outcome — exactly 3 of 20 — is what scripts/test-migrations.sh asserts against a real database.
 */
export function LedgerRace() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useInView(ref, 0.4);
  const [mode, setMode] = useState<Mode>("atomic");
  const [step, setStep] = useState(0);
  const [run, setRun] = useState(0);
  const result = race(mode, RACE.requests, RACE.costUsd, RACE.capUsd);

  useEffect(() => {
    if (!shown) return;
    if (prefersReducedMotion()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reduced motion: jump to the outcome
      setStep(RACE.requests);
      return;
    }
    setStep(0);
    let i = 0;
    const t = window.setInterval(() => {
      i += 1;
      setStep(i);
      if (i >= RACE.requests) window.clearInterval(t);
    }, 70);
    return () => window.clearInterval(t);
  }, [shown, mode, run]);

  const done = step >= RACE.requests;
  const spentSoFar = result.admitted.slice(0, step).filter(Boolean).length * RACE.costUsd;
  const max = RACE.requests * RACE.costUsd;
  const capAt = RACE.capUsd / max;
  const admitted = result.admitted.filter(Boolean).length;
  // Running total after each request — past the budget only when checks don't see each other.
  const totals = result.admitted.map((_, i) => result.admitted.slice(0, i + 1).filter(Boolean).length * RACE.costUsd);
  const tone = (i: number) =>
    i >= step
      ? "bg-white/[0.06] text-white/40"
      : !result.admitted[i]
        ? "bg-white/[0.04] text-white/30 line-through"
        : totals[i] > RACE.capUsd + 1e-9
          ? "bg-red-600 text-white"
          : "bg-emerald-600 text-white";

  return (
    <div ref={ref} className="rounded-2xl bg-[#0e1115] p-6 ring-1 ring-white/[0.08] sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="radiogroup" aria-label="How spend is checked" className="flex rounded-lg bg-white/[0.05] p-1 text-xs font-medium">
          {(
            [
              ["checkThenWrite", "Check, then write"],
              ["atomic", "Reserve atomically"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-1.5 transition-colors ${mode === m ? "bg-cerion-paper text-cerion-stage" : "text-white/60 hover:text-white"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setRun((r) => r + 1)} className="text-xs font-medium text-white/60 underline-offset-4 hover:text-white hover:underline">
          Replay
        </button>
      </div>

      <ol className="mt-6 grid grid-cols-5 gap-1.5 sm:grid-cols-10" aria-label={`${RACE.requests} simultaneous ${usd(RACE.costUsd)} renders`}>
        {result.admitted.map((_, i) => (
          <li key={i} className={`flex h-10 items-center justify-center rounded-[3px] font-mono text-[11px] transition-colors duration-200 ${tone(i)}`}>
            {String(i + 1).padStart(2, "0")}
          </li>
        ))}
      </ol>

      <div className="mt-6">
        <div className="relative h-3 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="absolute inset-y-0 left-0 bg-emerald-500 transition-[width] duration-150" style={{ width: `${Math.min(spentSoFar, RACE.capUsd) / max * 100}%` }} />
          {spentSoFar > RACE.capUsd && (
            <div
              className="absolute inset-y-0 bg-red-500 transition-[width] duration-150"
              style={{ left: `${capAt * 100}%`, width: `${((spentSoFar - RACE.capUsd) / max) * 100}%` }}
            />
          )}
          <div className="absolute inset-y-[-4px] w-0.5 bg-cerion-paper" style={{ left: `${capAt * 100}%` }} />
        </div>
        <div className="relative mt-2 h-4 text-[11px] text-white/45">
          <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${capAt * 100}%` }}>
            budget {usd(RACE.capUsd)}
          </span>
          <span className="absolute right-0">
            spent <span className="font-mono text-cerion-paper">{usd(spentSoFar)}</span>
          </span>
        </div>
      </div>

      <p className="mt-6 min-h-[4.5rem] text-sm leading-relaxed text-white/65" aria-live="polite">
        {!done
          ? "…"
          : mode === "atomic"
            ? `Exactly ${admitted} admitted for ${usd(result.spentUsd)}. The other ${RACE.requests - admitted} were refused before anything ran, so they cost nothing. Our test suite runs this exact race against the real database, with ${RACE.requests} parallel sessions, on every change.`
            : `Every request read the same starting total and passed. Worst case: ${usd(result.spentUsd)} against a ${usd(RACE.capUsd)} budget — which is why the check and the write are now one locked step.`}
      </p>
    </div>
  );
}
