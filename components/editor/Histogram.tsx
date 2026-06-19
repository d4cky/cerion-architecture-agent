"use client";

import { useMemo } from "react";

/** Lightweight RGB luminance histogram sampled from a small thumbnail. */
export function Histogram({ thumb }: { thumb: ImageData | null }) {
  const path = useMemo(() => {
    if (!thumb) return null;
    const bins = new Array(64).fill(0);
    const d = thumb.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) / 255;
      bins[Math.min(63, Math.floor(lum * 64))]++;
    }
    const max = Math.max(...bins, 1);
    const W = 256, H = 48;
    let p = `M0,${H} `;
    bins.forEach((v, i) => {
      const x = (i / 63) * W;
      const y = H - (v / max) * H;
      p += `L${x.toFixed(1)},${y.toFixed(1)} `;
    });
    p += `L${W},${H} Z`;
    return p;
  }, [thumb]);

  return (
    <svg viewBox="0 0 256 48" className="h-12 w-full rounded bg-neutral-950">
      {path && <path d={path} fill="#ffffff22" stroke="#ffffff66" strokeWidth={1} />}
    </svg>
  );
}
