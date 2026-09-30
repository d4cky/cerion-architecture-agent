"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True once the element has scrolled into view (and stays true): starts one-shot animations. A
 * `rootMargin` such as "100% 0px" fires early instead — for preloading what's about to be needed.
 */
export function useInView(ref: RefObject<Element | null>, threshold = 0.35, rootMargin = "0px"): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- no observer: show the end state
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold, rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, seen, threshold, rootMargin]);
  return seen;
}
