"use client";

import { useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { DRIFT, DRIFT_MAP_URL, LINEWORK, V1, V2, V4 } from "@/lib/landing/session";

/**
 * The complaint architects have about AI renders is drift: a window that wasn't drawn, a column
 * that moved. Here the building's own linework lies over the example project — first as Cerion's
 * structural models render it (different light, same lines), then as a generic model returns it,
 * where the lines miss and the drift map shows where. In the product the critic scores every
 * render's consistency with its source, so a drifted one is flagged and ranks last.
 */
const VERSIONS = [
  { r: V1, name: "Midday" },
  { r: V2, name: "Golden hour" },
  { r: V4, name: "Dusk" },
] as const;

type Mode = "structural" | "generic";

export function GeometryCheck() {
  const [mode, setMode] = useState<Mode>("structural");
  const [id, setId] = useState<string>(V4.id);
  const [lines, setLines] = useState(0.75);
  const [showDrift, setShowDrift] = useState(true);
  const current = VERSIONS.find((v) => v.r.id === id) ?? VERSIONS[2];
  const generic = mode === "generic";
  const shownId = generic ? DRIFT.id : id;

  return (
    <div className="flex flex-1 flex-col">
      <div className="relative mx-5 aspect-video overflow-hidden rounded-xl ring-1 ring-white/10 sm:mx-6">
        <RenderImage
          key={shownId}
          id={shownId}
          alt={generic ? "The dusk render from a generic model, with the drawing laid over it" : `${current.r.title} with the drawing laid over it`}
          lazy
          className="absolute inset-0 animate-fade-scale-in"
        />
        <picture>
          {LINEWORK.avif && <source srcSet={LINEWORK.avif} type="image/avif" />}
          <img
            src={LINEWORK.full}
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
            // Against a drifted render the drawing turns white, so the drift map's red stands apart.
            style={{ opacity: lines, filter: generic ? "grayscale(1) brightness(2.2)" : undefined }}
          />
        </picture>
        {generic && showDrift && (
          // eslint-disable-next-line @next/next/no-img-element -- a same-origin overlay, sized with the render
          <img src={DRIFT_MAP_URL} alt="" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full animate-fade-scale-in object-cover" />
        )}
        {generic ? (
          <span className="absolute left-3 top-3 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-semibold text-white">
            {DRIFT.label} · QC {DRIFT.qc.toFixed(2)} · drifted
          </span>
        ) : (
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
            {current.r.label} · QC {current.r.qc?.toFixed(2)}
          </span>
        )}
      </div>

      <div className="space-y-3 px-5 py-4 sm:px-6">
        <div className="flex gap-1 rounded-lg bg-white/[0.04] p-1" role="radiogroup" aria-label="Which model rendered it">
          {(
            [
              ["structural", "Cerion · structural"],
              ["generic", "A generic model"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
                mode === m ? (m === "generic" ? "bg-red-500/20 text-red-100" : "bg-white/[0.12] text-cerion-paper") : "text-white/55 hover:text-white/80"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {generic ? (
          <label className="flex items-center gap-2 text-xs text-white/70">
            <input type="checkbox" checked={showDrift} onChange={(e) => setShowDrift(e.target.checked)} className="h-3.5 w-3.5 accent-red-500" />
            Show where it left your drawing
          </label>
        ) : (
          <div className="flex gap-1" role="radiogroup" aria-label="Light">
            {VERSIONS.map((v) => (
              <button
                key={v.r.id}
                type="button"
                role="radio"
                aria-checked={v.r.id === id}
                onClick={() => setId(v.r.id)}
                className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  v.r.id === id ? "bg-white/[0.1] text-cerion-paper" : "text-white/50 hover:text-white/80"
                }`}
              >
                {v.name}
              </button>
            ))}
          </div>
        )}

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
        <p className="text-xs leading-relaxed text-white/45" aria-live="polite">
          {generic
            ? "Its lines miss the drawing: the building moved with the camera. Scored low on consistency, it's flagged and ranked last — you see the one that kept your geometry."
            : "Every line still lands on the building, in any light. The structural models keep the geometry; the light is the only thing that changed."}
        </p>
      </div>
    </div>
  );
}
