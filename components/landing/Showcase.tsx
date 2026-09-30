"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CHAPTERS, WINDOW, chapterAt, fitFocus, focusFor, showcaseAt, type ShowcaseState } from "@/lib/landing/showcase";
import { StudioReplica } from "@/components/landing/studio/StudioReplica";
import { prefersReducedMotion, useSectionProgress } from "./useSectionProgress";
import { useInView } from "./useInView";
import { DUSK_CANDIDATES, TIMELINE, imageFor } from "@/lib/landing/session";

/**
 * The product, step by step: a tall section with a sticky stage. Scrolling scrubs an example Cerion
 * session (lib/landing/showcase.ts) — each step is one short action in the real app UI, flat on the
 * page like a screen recording. On tablets and up the whole window is pinned in one place; on phones
 * (a frame under 640 px, where the whole window would be unreadably small) the frame zooms into the
 * part of the UI the step is about and pans as the action moves. Wide screens put the captions
 * beside it, small ones below it.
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
  // Fetch the renders the replay will resolve a screen before the section arrives, so each one is
  // ready the moment it's revealed instead of loading mid-scroll.
  const near = useInView(sectionRef, 0, "100% 0px");

  return (
    <section ref={sectionRef} id="product" aria-label="Cerion, step by step" className="relative" style={{ height: "600vh" }}>
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <Stage state={state} />
        <Captions state={state} />
        <Progress state={state} />
      </div>
      {near && <Preload />}
    </section>
  );
}

// ── Stage ────────────────────────────────────────────────────────────────────────────────────────

function Stage({ state }: { state: ShowcaseState }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const f = frameRef.current;
    if (!f) return;
    const fit = () => setBox({ w: f.clientWidth, h: f.clientHeight });
    const ro = new ResizeObserver(fit);
    ro.observe(f);
    fit();
    return () => ro.disconnect();
  }, []);
  const compact = box.w > 0 && box.w < 640;
  const scale = Math.min(box.w / WINDOW.width, box.h / WINDOW.height);
  const focus = compact ? fitFocus(focusFor(state), box.w, box.h) : null;

  return (
    <div
      ref={frameRef}
      className="absolute inset-x-3 top-[12svh] aspect-square max-h-[48svh] sm:inset-x-6 sm:aspect-[1280/764] sm:max-h-none lg:inset-x-auto lg:bottom-[9vh] lg:left-[max(34vw,30rem)] lg:right-[3vw] lg:top-[9vh] lg:aspect-auto short:inset-x-auto short:bottom-[4svh] short:left-[40vw] short:right-3 short:top-[19svh] short:aspect-auto short:max-h-none"
    >
      {focus ? (
        <div className="absolute inset-0 overflow-hidden rounded-xl bg-neutral-50 shadow-[0_30px_100px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/10">
          <div
            className="origin-top-left transition-transform duration-700 ease-out-expo motion-reduce:transition-none"
            style={{ transform: `translate(${focus.x}px, ${focus.y}px) scale(${focus.scale})`, width: WINDOW.width, height: WINDOW.height }}
          >
            <StudioReplica s={state} />
          </div>
        </div>
      ) : (
        scale > 0 && (
          <div
            className="absolute left-1/2 top-1/2 overflow-hidden rounded-xl shadow-[0_30px_100px_-20px_rgba(0,0,0,0.7)] ring-1 ring-white/10"
            style={{ width: WINDOW.width * scale, height: WINDOW.height * scale, transform: "translate(-50%, -50%)" }}
          >
            <div className="origin-top-left" style={{ transform: `scale(${scale})`, width: WINDOW.width, height: WINDOW.height }}>
              <StudioReplica s={state} />
            </div>
          </div>
        )
      )}
    </div>
  );
}

/** Hidden pictures with the same sources RenderImage uses, so the browser cache is warm. */
function Preload() {
  const ids = [...new Set([...TIMELINE.map((r) => r.id), ...DUSK_CANDIDATES.map((r) => r.id)])];
  return (
    <div hidden aria-hidden>
      {ids.map((id) => {
        const src = imageFor({ id });
        return (
          <picture key={id}>
            {src.avif && <source srcSet={src.avif} type="image/avif" />}
            <img src={src.full} alt="" decoding="async" fetchPriority="low" />
          </picture>
        );
      })}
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
            // Phones: just below the square, height-capped stage. Tablets: below the whole window
            // (its height follows the width, 764/1280).
            className={`absolute left-5 right-5 top-[calc(12svh+min(100vw-1.5rem,48svh)+1.5rem)] transition-[opacity,transform] ease-out-expo sm:left-6 sm:right-6 sm:top-[calc(12svh+(100vw-3rem)*0.597+2.5rem)] sm:max-w-xl lg:left-[6vw] lg:right-auto lg:top-[34vh] lg:max-w-[23rem] short:left-5 short:right-auto short:top-[24svh] short:max-w-[34vw] ${
              active
                ? "translate-y-0 opacity-100 delay-200 duration-500"
                : `${i < state.index ? "-translate-y-4" : "translate-y-4"} opacity-0 duration-200`
            }`}
            aria-hidden={!active}
          >
            <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">{c.eyebrow}</p>
            <h2 className="mt-3 text-balance text-2xl font-semibold leading-tight tracking-[-0.01em] text-cerion-paper sm:text-4xl short:mt-2 short:text-xl">{c.title}</h2>
            <p className="mt-3 text-sm leading-relaxed text-white/60 sm:text-base short:mt-2 short:text-xs">{c.body}</p>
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
