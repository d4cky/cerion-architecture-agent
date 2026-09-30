"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * How far the page has scrolled through a tall section with a sticky stage: 0 when its top meets
 * the top of the viewport, 1 when its bottom meets the bottom. Read once per animation frame.
 *
 * `ease` (0..1 per frame) glides toward the scroll position so wheel steps don't jump; 0 follows
 * the scroll exactly (reduced motion, or when the consumer eases on its own).
 */
export function useSectionProgress(ref: RefObject<HTMLElement | null>, ease = 0): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let target = 0;
    let current = 0;
    let raf = 0;
    const read = () => {
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      target = total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
    };
    const tick = () => {
      raf = 0;
      current = ease > 0 ? current + (target - current) * ease : target;
      if (Math.abs(target - current) < 0.0004) current = target;
      setProgress(current);
      if (current !== target) raf = requestAnimationFrame(tick);
    };
    const onScroll = () => {
      read();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    read();
    current = target;
    setProgress(current);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref, ease]);

  return progress;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
