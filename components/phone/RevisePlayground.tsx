"use client";

import { useState } from "react";
import { byId, EXAMPLE_NOTE } from "@/lib/landing/session";

/**
 * The phone landing's one interactive piece: Cerion's loop in a thumb's reach. Tap an instruction and
 * the example building is revised: same building, new light, view or material. Static images and a
 * crossfade; nothing calls the API.
 */
const STEPS = [
  { id: "day", chip: "Midday" },
  { id: "golden", chip: "Golden hour" },
  { id: "dusk", chip: "Dusk" },
  { id: "aerial", chip: "From above" },
  { id: "charred", chip: "Charred timber" },
] as const;

export function RevisePlayground() {
  const [current, setCurrent] = useState(1);
  const render = byId(STEPS[current].id);

  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-xl bg-white/[0.04]">
        {STEPS.map((s, i) => (
          <picture key={s.id}>
            <source srcSet={`/landing/demo/${s.id}.avif`} type="image/avif" />
            <img
              src={`/landing/demo/${s.id}.webp`}
              alt={i === current ? `The example pavilion: ${byId(s.id).title}` : ""}
              loading="lazy"
              decoding="async"
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 motion-reduce:transition-none ${i === current ? "opacity-100" : "opacity-0"}`}
            />
          </picture>
        ))}
        <span className="absolute left-2.5 top-2.5 rounded bg-black/55 px-1.5 py-0.5 font-display text-[11px] text-white/85 backdrop-blur-sm">
          {render.label}
        </span>
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Instructions">
        {STEPS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setCurrent(i)}
            aria-pressed={i === current}
            className={`h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${
              i === current ? "border-cerion-accent bg-cerion-accent/15 text-cerion-paper" : "border-white/15 text-white/65 active:bg-white/5"
            }`}
          >
            {s.chip}
          </button>
        ))}
      </div>

      <p className="mt-3 text-pretty text-[15px] leading-relaxed text-white/80" aria-live="polite">
        <span className="text-white/45">You: </span>“{render.typed}”
      </p>
      <p className="mt-1.5 text-xs text-white/45">
        {render.credits === 0 ? "Included in the Studio plan" : `${render.credits} credits`}
        {render.qc !== null && ` · quality check ${Math.round(render.qc * 100)}/100`}
      </p>
      <p className="mt-3 text-[11px] text-white/30">{EXAMPLE_NOTE}</p>
    </div>
  );
}
