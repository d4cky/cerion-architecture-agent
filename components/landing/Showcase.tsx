"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CHAPTERS, WINDOW, chapterAt, focusAt, showcaseAt, type ShowcaseState } from "@/lib/landing/showcase";
import { StudioReplica } from "@/components/landing/studio/StudioReplica";
import { prefersReducedMotion, useSectionProgress } from "./useSectionProgress";

/**
 * The product, step by step: a tall section with a sticky stage. Scrolling scrubs a replayed Cerion
 * session (lib/landing/showcase.ts) — each step is one short action in the real app UI, flat on the
 * page like a screen recording. Wide screens show the whole window beside the captions; small ones
 * zoom to wherever the current action happens.
 */

/** Reduced motion: no scrubbed animation — each chapter shows its finished state. */
function settled(p: number): number {
  return chapterAt(p).chapter.end - 0.0005;
}

export function Showcase() {
  const sectionRef = useRef<HTMLElement>(null);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads a browser-only preference once
    setReduced(prefersReducedMotion());
  }, []);
  const progress = useSectionProgress(sectionRef, reduced ? 0 : 0.18);
  const state = useMemo(() => showcaseAt(reduced ? settled(progress) : progress), [progress, reduced]);

  return (
    <section ref={sectionRef} id="product" aria-label="Cerion, step by step" className="relative" style={{ height: "600vh" }}>
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <Stage state={state} />
        <Captions state={state} />
        <Progress state={state} />
      </div>
    </section>
  );
}

// ── Stage ────────────────────────────────────────────────────────────────────────────────────────

function Stage({ state }: { state: ShowcaseState }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Layout follows the viewport (Tailwind's lg), not the frame, whose size depends on the layout.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => setWide(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    const f = frameRef.current;
    if (!f) return;
    const ro = new ResizeObserver(() => setBox({ w: f.clientWidth, h: f.clientHeight }));
    ro.observe(f);
    setBox({ w: f.clientWidth, h: f.clientHeight });
    return () => ro.disconnect();
  }, [wide]);

  const focus = wide ? { x: 0, y: 0, w: WINDOW.width, h: WINDOW.height } : focusAt(state);
  const scale = box.w && box.h ? Math.min(box.w / focus.w, box.h / focus.h) : 0;
  const tx = (box.w - focus.w * scale) / 2 - focus.x * scale;
  const ty = (box.h - focus.h * scale) / 2 - focus.y * scale;

  return (
    <div
      ref={frameRef}
      className={`absolute overflow-hidden ${
        wide ? "inset-y-[10vh] left-[max(34vw,30rem)] right-[3vw]" : "inset-x-3 top-[9svh] h-[52svh] rounded-2xl ring-1 ring-white/10"
      }`}
    >
      {scale > 0 && (
        <div
          className="absolute left-0 top-0 origin-top-left transition-transform duration-700 ease-out-expo motion-reduce:transition-none"
          style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})`, width: WINDOW.width, height: WINDOW.height }}
        >
          <StudioReplica s={state} />
        </div>
      )}
    </div>
  );
}

// ── Captions + progress ────────────────────────────────────────────────────────────────────────

function Captions({ state }: { state: ShowcaseState }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {CHAPTERS.map((c, i) => {
        const active = i === state.index;
        return (
          <div
            key={c.id}
            // Out fast, in after a beat, so two captions never sit on top of each other.
            className={`absolute bottom-[5svh] left-5 right-5 transition-[opacity,transform] ease-out-expo sm:left-[6vw] sm:right-auto sm:max-w-[23rem] lg:bottom-auto lg:top-[34vh] ${
              active
                ? "translate-y-0 opacity-100 delay-200 duration-500"
                : `${i < state.index ? "-translate-y-4" : "translate-y-4"} opacity-0 duration-200`
            }`}
            aria-hidden={!active}
          >
            <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">{c.eyebrow}</p>
            <h2 className="mt-3 text-balance text-2xl font-semibold leading-tight tracking-[-0.01em] text-cerion-paper sm:text-4xl">{c.title}</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/60 sm:text-base">{c.body}</p>
          </div>
        );
      })}
    </div>
  );
}

function Progress({ state }: { state: ShowcaseState }) {
  return (
    <div className="pointer-events-none absolute bottom-6 right-6 hidden items-center gap-1.5 lg:flex" aria-hidden>
      {CHAPTERS.map((c, i) => (
        <span
          key={c.id}
          className={`h-1.5 rounded-[1px] transition-all duration-500 ${i === state.index ? "w-6 bg-cerion-accent" : i < state.index ? "w-1.5 bg-white/50" : "w-1.5 bg-white/15"}`}
        />
      ))}
    </div>
  );
}
