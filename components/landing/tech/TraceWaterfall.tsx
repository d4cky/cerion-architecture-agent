"use client";

import { useRef, useState } from "react";
import { LAYER_LABEL, TRACE, type SpanLayer } from "@/lib/landing/tech";
import { V1, V2 } from "@/lib/landing/session";
import { useInView } from "@/components/landing/useInView";

/**
 * One revision, drawn the way an engineer would look at it: a distributed trace. The bars grow in
 * order when the panel scrolls into view; each row opens what that step does and why.
 */
const LAYER_TONE: Record<SpanLayer, string> = {
  studio: "#bdbdbd",
  compiler: "#60a5fa",
  budget: "#34d399",
  engine: "#ff5722",
  vault: "#a78bfa",
  critic: "#fbbf24",
};

export function TraceWaterfall() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useInView(ref, 0.3);
  const [selected, setSelected] = useState("reserve");
  const span = TRACE.find((s) => s.id === selected) ?? TRACE[0];
  const layers = Array.from(new Set(TRACE.map((s) => s.layer)));

  return (
    <div ref={ref} className="overflow-hidden rounded-2xl bg-[#0e1115] ring-1 ring-white/[0.08]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3">
        <p className="font-mono text-xs text-white/60">
          <span className="text-cerion-accent">trace</span> · revise {V1.label} → {V2.label} · {TRACE.length} spans
        </p>
        <ul className="flex flex-wrap gap-3" aria-label="Layers">
          {layers.map((l) => (
            <li key={l} className="flex items-center gap-1.5 text-[11px] text-white/55">
              <span className="h-2 w-2 rounded-[1px]" style={{ background: LAYER_TONE[l] }} />
              {LAYER_LABEL[l]}
            </li>
          ))}
        </ul>
      </div>

      <ol className="divide-y divide-white/[0.04]">
        {TRACE.map((s, i) => {
          const on = s.id === selected;
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setSelected(s.id)}
                aria-pressed={on}
                className={`grid w-full grid-cols-[minmax(0,1fr)] items-center gap-2 px-5 py-2.5 text-left transition-colors sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-5 ${
                  on ? "bg-white/[0.05]" : "hover:bg-white/[0.025]"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-[1px]" style={{ background: LAYER_TONE[s.layer] }} />
                  <span className={`truncate font-mono text-xs ${on ? "text-cerion-paper" : "text-white/60"}`}>{s.name}</span>
                  {s.optional && <span className="shrink-0 rounded bg-white/10 px-1 text-[9px] uppercase tracking-wide text-white/50">opt</span>}
                </span>
                <span className="relative h-3.5 rounded-sm bg-white/[0.03]">
                  <span
                    className="absolute inset-y-0 rounded-sm transition-transform duration-500 ease-out motion-reduce:transition-none"
                    style={{
                      left: `${s.start * 100}%`,
                      width: `max(${(s.end - s.start) * 100}%, 6px)`,
                      background: LAYER_TONE[s.layer],
                      opacity: on ? 1 : 0.75,
                      transformOrigin: "left",
                      transform: `scaleX(${shown ? 1 : 0})`,
                      transitionDelay: shown ? `${i * 140}ms` : "0ms",
                    }}
                  />
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="grid gap-2 border-t border-white/[0.06] px-5 py-5 sm:grid-cols-[15rem_minmax(0,1fr)] sm:gap-5" aria-live="polite">
        <p className="font-display text-[11px] uppercase tracking-[0.18em]" style={{ color: LAYER_TONE[span.layer] }}>
          {LAYER_LABEL[span.layer]}
          {span.optional ? " · optional" : ""}
        </p>
        <div>
          <p className="text-base font-semibold text-cerion-paper">{span.title}</p>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-white/60">{span.detail}</p>
        </div>
      </div>
      <p className="border-t border-white/[0.06] px-5 py-3 text-[11px] text-white/35">
        The steps and their order are what the product runs. Bar lengths are indicative — generation takes most of the time.
      </p>
    </div>
  );
}
