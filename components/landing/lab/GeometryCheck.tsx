"use client";

import { useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { LINEWORK, V1, V2, V4 } from "@/lib/landing/session";

/**
 * The complaint architects have about AI renders is drift: a window that wasn't drawn, a column
 * that moved. Here the building's own linework lies over three versions of the example project —
 * different light, same lines. In the product the structural models keep the geometry and the
 * critic scores every render's consistency with its source, so a render that drifts ranks last.
 */
const VERSIONS = [
  { r: V1, name: "Midday" },
  { r: V2, name: "Golden hour" },
  { r: V4, name: "Dusk" },
] as const;

export function GeometryCheck() {
  const [id, setId] = useState<string>(V4.id);
  const [lines, setLines] = useState(0.75);
  const current = VERSIONS.find((v) => v.r.id === id) ?? VERSIONS[2];

  return (
    <div className="flex flex-1 flex-col">
      <div className="relative mx-5 aspect-video overflow-hidden rounded-xl ring-1 ring-white/10 sm:mx-6">
        <RenderImage key={id} id={id} alt={`${current.r.title} with the drawing laid over it`} lazy className="absolute inset-0 animate-fade-scale-in" />
        <picture>
          {LINEWORK.avif && <source srcSet={LINEWORK.avif} type="image/avif" />}
          <img
            src={LINEWORK.full}
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
            style={{ opacity: lines }}
          />
        </picture>
        <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
          {current.r.label} · QC {current.r.qc?.toFixed(2)}
        </span>
      </div>

      <div className="space-y-3 px-5 py-4 sm:px-6">
        <div className="flex gap-1 rounded-lg bg-white/[0.04] p-1" role="radiogroup" aria-label="Version">
          {VERSIONS.map((v) => (
            <button
              key={v.r.id}
              type="button"
              role="radio"
              aria-checked={v.r.id === id}
              onClick={() => setId(v.r.id)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                v.r.id === id ? "bg-white/[0.12] text-cerion-paper" : "text-white/55 hover:text-white/80"
              }`}
            >
              {v.name}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-3 text-xs text-white/55">
          <span className="shrink-0">Your drawing</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={lines}
            onChange={(e) => setLines(Number(e.target.value))}
            className="h-1 w-full cursor-pointer accent-cerion-accent"
          />
        </label>
        <p className="text-xs leading-relaxed text-white/45">Every line still lands on the building. A render that drifts from its source scores low on consistency and ranks last.</p>
      </div>
    </div>
  );
}
