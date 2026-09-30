"use client";

import { useId, useMemo, useState } from "react";
import { BRIEF_ROWS, matchVocabulary, type VocabCategory, type VocabEntry } from "@/lib/landing/lab";

/**
 * Type the way you'd talk to a visualiser; watch it become a structured brief. This runs the same
 * vocabulary matching the studio's compiler starts from, live in the browser — nothing is sent.
 */
const EXAMPLES = [
  "Make it dusk with oak cladding and keep the glass",
  "Rainy and overcast, brick, shot from a drone",
  "Cozy scandinavian feel, lots of plants, golden hour",
  "Snowy night, marble, telephoto detail of the entrance",
];

const TONE: Record<VocabCategory, string> = {
  material: "bg-amber-500/15 text-amber-200 ring-amber-400/30",
  lighting: "bg-orange-500/15 text-orange-200 ring-orange-400/30",
  time: "bg-orange-500/15 text-orange-200 ring-orange-400/30",
  weather: "bg-sky-500/15 text-sky-200 ring-sky-400/30",
  camera: "bg-violet-500/15 text-violet-200 ring-violet-400/30",
  mood: "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30",
};

export function BriefCompiler({ vocab }: { vocab: VocabEntry[] }) {
  const [text, setText] = useState(EXAMPLES[0]);
  const [locked, setLocked] = useState(true);
  const inputId = useId();
  const found = useMemo(() => matchVocabulary(text, vocab), [text, vocab]);

  return (
    <div className="grid h-full gap-5 p-5 sm:p-6 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <label htmlFor={inputId} className="text-xs font-medium text-white/50">
          Say it the way you would to a visualiser
        </label>
        <textarea
          id={inputId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={240}
          className="w-full resize-none rounded-xl bg-white/[0.05] px-4 py-3 text-base leading-relaxed text-cerion-paper ring-1 ring-white/10 transition focus:outline-none focus:ring-2 focus:ring-cerion-accent sm:text-sm"
        />
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setText(e)}
              className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${e === text ? "bg-white/15 text-white" : "bg-white/[0.04] text-white/55 hover:bg-white/10 hover:text-white"}`}
            >
              {e.split(" ").slice(0, 4).join(" ")}…
            </button>
          ))}
        </div>
        <label className="mt-auto flex cursor-pointer items-center gap-3 pt-2 text-sm text-white/70">
          <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} className="peer sr-only" />
          <span
            aria-hidden
            className="relative h-5 w-9 rounded-full bg-white/15 transition-colors peer-checked:bg-cerion-accent peer-focus-visible:ring-2 peer-focus-visible:ring-white/60"
          >
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${locked ? "translate-x-4" : "translate-x-0.5"}`} />
          </span>
          Lock the building&apos;s geometry
        </label>
      </div>

      <div className="rounded-xl bg-black/30 p-4 ring-1 ring-white/[0.07]" aria-live="polite">
        <div className="flex items-center justify-between">
          <p className="font-display text-[11px] uppercase tracking-[0.18em] text-white/45">Structured brief</p>
          <p className="text-[11px] text-white/45 tabular-nums">{found.length} understood</p>
        </div>
        <dl className="mt-3 space-y-2.5 text-sm">
          <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
            <dt className="text-white/45">Structure</dt>
            <dd className={locked ? "text-emerald-300" : "text-white/80"}>{locked ? "Kept exactly — massing, openings, camera" : "Free to change"}</dd>
          </div>
          {BRIEF_ROWS.map((row) => {
            const hits = found.filter((f) => row.categories.includes(f.category));
            return (
              <div key={row.key} className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-2">
                <dt className="pt-0.5 text-white/45">{row.label}</dt>
                <dd className="flex min-h-6 flex-wrap gap-1.5">
                  {hits.length === 0 ? (
                    <span className="pt-0.5 text-white/30">{row.fallback}</span>
                  ) : (
                    hits.map((h) => (
                      <span key={h.term} className={`animate-fade-scale-in rounded-md px-2 py-0.5 text-xs font-medium capitalize ring-1 ring-inset ${TONE[h.category]}`}>
                        {h.term}
                      </span>
                    ))
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
}
