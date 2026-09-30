"use client";

import { useEffect, useRef, useState } from "react";
import { CerionMark } from "@/components/brand/CerionMark";

const COLS = 12;
const ROWS = 8;
const BRICKS = 14;
/** Never hold the page longer than this, whatever is still loading. */
const MAX_MS = 1900;
/** Repeat visits in the same session get the short version. */
const SEEN_KEY = "cerion:loader-seen";

/**
 * The first thing on screen, drawn in the brand's own language: the mark assembles tile by tile
 * (CSS, so it runs before hydration), a row of bricks fills with real progress — fonts ready,
 * the hero's first picture decoded — then the screen dissolves in a wave of tiles to reveal the page.
 * It marks <html data-cerion-loaded="1"> and fires `cerion:loaded` as it goes, which cues the hero's
 * sketch to draw itself in.
 *
 * Only shown when JS runs (`.js` on <html>); globals.css also hides it after 4 s no matter what, so
 * a script failure can never leave the page covered.
 */
export function LandingLoader() {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"loading" | "leaving" | "gone">("loading");
  const done = useRef(false);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_KEY) === "1";
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* private mode: always the full intro */
    }
    const started = performance.now();
    const budget = reduced || seen ? 350 : MAX_MS;
    const tasks: Promise<unknown>[] = [
      document.fonts?.ready ?? Promise.resolve(),
      // Whichever source <picture> picked for this screen (landscape/portrait, AVIF/WebP).
      document.querySelector<HTMLImageElement>("img[data-hero-first]")?.decode().catch(() => undefined) ?? Promise.resolve(),
    ];
    let finished = 0;
    tasks.forEach((t) => t.finally(() => (finished += 1)));

    let raf = 0;
    const tick = () => {
      const elapsed = performance.now() - started;
      // Real work drives most of the bar; time fills the rest so it never stalls short of 100.
      const real = finished / tasks.length;
      const byTime = Math.min(1, elapsed / budget);
      const p = Math.min(1, Math.max(byTime * 0.85, real * 0.9) + (real === 1 && byTime > 0.4 ? 0.1 : 0));
      setProgress((prev) => Math.max(prev, p));
      if ((real === 1 && elapsed > Math.min(budget, 700)) || elapsed >= budget) {
        if (!done.current) {
          done.current = true;
          setProgress(1);
          setPhase("leaving");
          window.setTimeout(() => setPhase("gone"), reduced ? 0 : 900);
          document.documentElement.dataset.cerionLoaded = "1";
          window.dispatchEvent(new Event("cerion:loaded"));
        }
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  if (phase === "gone") return null;
  const lit = Math.round(progress * BRICKS);

  return (
    <div
      className={`landing-loader fixed inset-0 z-[100] ${phase === "leaving" ? "pointer-events-none" : ""}`}
      role="progressbar"
      aria-label="Loading Cerion"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
    >
      {/* The dissolve: a grid of stage-coloured tiles that drop out in a diagonal wave. */}
      <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${COLS}, 1fr)`, gridTemplateRows: `repeat(${ROWS}, 1fr)` }}>
        {Array.from({ length: COLS * ROWS }, (_, i) => {
          const c = i % COLS;
          const r = Math.floor(i / COLS);
          return (
            <span
              key={i}
              className="bg-cerion-stage transition-[opacity,transform] duration-500 ease-out-expo"
              style={{
                transitionDelay: phase === "leaving" ? `${(c + r) * 28}ms` : "0ms",
                opacity: phase === "leaving" ? 0 : 1,
                transform: phase === "leaving" ? "scale(0.6)" : "none",
                // Hairline overlap so no seams show between tiles while opaque.
                margin: "-0.5px",
              }}
            />
          );
        })}
      </div>

      <div
        className={`absolute inset-0 flex flex-col items-center justify-center gap-7 transition-opacity duration-300 ${
          phase === "leaving" ? "opacity-0" : "opacity-100"
        }`}
      >
        <CerionMark size={76} tone="dark" assemble />
        <div className="flex flex-col items-center gap-3">
          <div className="flex gap-[3px]" aria-hidden>
            {Array.from({ length: BRICKS }, (_, i) => (
              <span
                key={i}
                className={`h-2 w-3 rounded-[1px] transition-colors duration-200 ${i < lit ? (i === lit - 1 ? "bg-cerion-accent" : "bg-cerion-paper") : "bg-white/10"}`}
              />
            ))}
          </div>
          <p className="font-display text-[11px] uppercase tracking-[0.3em] text-white/45 tabular-nums">
            Rendering {String(Math.round(progress * 100)).padStart(2, "0")}%
          </p>
        </div>
      </div>
    </div>
  );
}
