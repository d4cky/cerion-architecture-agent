"use client";

import { useEffect, useRef } from "react";

// Warm the browser cache for compare URLs so picker swaps feel instant.
// Keyed on the URL strings (not the array identity) so it only runs when a URL
// actually changes — the caller re-renders on every zoom/pan/slider drag.
export function useCompareImagePreload(...urls: (string | undefined)[]) {
  const doneRef = useRef<Set<string>>(new Set());
  const key = urls.join("|");

  useEffect(() => {
    for (const url of urls) {
      if (!url || doneRef.current.has(url)) continue;
      doneRef.current.add(url);
      const img = new Image();
      img.decoding = "async";
      img.src = url;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
