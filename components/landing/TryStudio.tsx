"use client";

import { useEffect, useRef, useState } from "react";
import { EXAMPLE_NOTE, SESSION, TIMELINE, byId, type SessionRender } from "@/lib/landing/session";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { revealAt } from "@/lib/landing/reveal";

/**
 * "Now you drive": the example project, interactive. Switch versions (each resolves through the
 * render passes), open a compare run's candidates, drag a before/after slider between any two
 * versions, read the instruction, model, QC and cost. The studio's own UI vocabulary; nothing here
 * calls the API or touches an account.
 */
function useReveal(key: string): number {
  const [reveal, setReveal] = useState(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const r = revealAt(t, start, 520);
      setReveal(r);
      if (r < 1) raf = requestAnimationFrame(tick);
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restart the render passes for the newly selected version
    setReveal(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return reveal;
}

const usd = (n: number) => `$${n.toFixed(n < 0.1 ? 3 : 2)}`;

export function TryStudio() {
  const [currentId, setCurrentId] = useState<string>(TIMELINE[3].id);
  const [compare, setCompare] = useState(false);
  const [compareWith, setCompareWith] = useState<string>(TIMELINE[0].id);
  const [split, setSplit] = useState(0.5);
  const [showPrompt, setShowPrompt] = useState(false);
  const current = byId(currentId);
  const reveal = useReveal(currentId);
  const siblings: SessionRender[] = current.batch ? SESSION.renders.filter((r) => r.batch === current.batch) : [];
  const dragging = useRef(false);
  const viewportRef = useRef<HTMLDivElement>(null);

  const setFromPointer = (clientX: number) => {
    const el = viewportRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setSplit(Math.min(1, Math.max(0, (clientX - r.left) / r.width)));
  };

  return (
    <section id="try" className="cv-section relative scroll-mt-16 px-5 py-28 sm:px-8 sm:py-36">
      <div className="mx-auto max-w-[1200px]">
        <p className="font-display text-xs uppercase tracking-[0.2em] text-cerion-accent">Try it</p>
        <h2 className="mt-3 max-w-3xl text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em] text-cerion-paper sm:text-6xl">Now you drive.</h2>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/60 sm:text-lg">
          The same project you just watched, as it sits in the studio: four versions, two model shoot-outs, every instruction kept.
        </p>

        <div className="mt-12 overflow-hidden rounded-2xl bg-neutral-50 text-neutral-900 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.7)] ring-1 ring-white/10">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 bg-white px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-neutral-400">{SESSION.project.workflow}</p>
              <p className="truncate text-base font-semibold tracking-tight text-neutral-950">{current.title}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPrompt((v) => !v)}
                aria-expanded={showPrompt}
                className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-400"
              >
                {showPrompt ? "Hide instruction" : "Show instruction"}
              </button>
              <button
                type="button"
                onClick={() => setCompare((v) => !v)}
                aria-pressed={compare}
                className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                  compare ? "border-cerion-accent bg-cerion-accent text-white" : "border-neutral-300 bg-white text-neutral-700 hover:border-cerion-accent/50"
                }`}
              >
                Compare
              </button>
            </div>
          </div>

          <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="p-3 sm:p-5">
              <div
                ref={viewportRef}
                className={`relative aspect-video overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 ${compare ? "cursor-ew-resize touch-none" : ""}`}
                onPointerDown={(e) => {
                  if (!compare) return;
                  dragging.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setFromPointer(e.clientX);
                }}
                onPointerMove={(e) => dragging.current && setFromPointer(e.clientX)}
                onPointerUp={() => (dragging.current = false)}
              >
                <RenderImage id={currentId} alt={`${current.title} — ${current.modelLabel}`} reveal={reveal} className="absolute inset-0" />
                {compare && (
                  <>
                    <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - split * 100}% 0 0)` }}>
                      <RenderImage id={compareWith} alt={byId(compareWith).title} className="absolute inset-0" />
                    </div>
                    <div className="pointer-events-none absolute inset-y-0 w-[2px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.15)]" style={{ left: `${split * 100}%` }}>
                      <span className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-sm font-bold text-neutral-700 shadow-md">⇆</span>
                    </div>
                    <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">{byId(compareWith).label}</span>
                    <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">{current.label}</span>
                    <label className="sr-only" htmlFor="try-split">Compare position</label>
                    <input
                      id="try-split"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(split * 100)}
                      onChange={(e) => setSplit(Number(e.target.value) / 100)}
                      className="absolute inset-x-0 bottom-0 h-6 w-full cursor-ew-resize opacity-0 focus-visible:opacity-100"
                    />
                  </>
                )}
                {!compare && (
                  <>
                    <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                      {current.label} · {current.modelLabel}
                    </span>
                    <span
                      className={`absolute right-3 top-3 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white ${
                        current.qc === null ? "bg-black/55 text-white/80" : "bg-emerald-600"
                      }`}
                    >
                      {current.qc === null ? "Unscored" : `QC ${current.qc.toFixed(2)}`}
                    </span>
                  </>
                )}
              </div>
              {showPrompt && (
                <p className="mt-3 animate-fade-scale-in rounded-xl border border-neutral-200 bg-white p-3 text-sm leading-relaxed text-neutral-600">{current.prompt}</p>
              )}
            </div>

            <aside className="border-t border-neutral-200 p-4 sm:p-5 lg:border-l lg:border-t-0">
              <p className="text-xs font-medium text-neutral-500">Version control</p>
              <ul className="mt-2 space-y-1.5" aria-label="Versions">
                {TIMELINE.map((v) => {
                  const active = v.batch ? current.batch === v.batch : currentId === v.id;
                  return (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => setCurrentId(v.id)}
                        aria-current={active}
                        className={`flex w-full items-center gap-3 rounded-lg border p-1.5 text-left transition-colors ${
                          active ? "border-neutral-900 bg-neutral-50" : "border-neutral-200 hover:border-neutral-300"
                        }`}
                      >
                        <RenderImage id={v.id} alt="" thumb lazy className="h-11 w-[72px] shrink-0 rounded-md" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-neutral-900">{v.label} · {v.title}</span>
                          <span className="block text-[11px] text-neutral-500">{v.batch ? "Compared 2 models" : v.modelLabel}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              {siblings.length > 1 && (
                <div className="mt-5">
                  <p className="text-xs font-medium text-neutral-500">Candidates in this run</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {siblings.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCurrentId(c.id)}
                        aria-pressed={c.id === currentId}
                        className={`relative aspect-square overflow-hidden rounded-lg border text-left ${c.id === currentId ? "border-neutral-900 ring-2 ring-neutral-900/10" : "border-neutral-200"}`}
                      >
                        <RenderImage id={c.id} alt={`${c.title} — ${c.modelLabel}`} thumb lazy className="absolute inset-0" />
                        {c.winner && (
                          <span className="absolute right-1.5 top-1.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-medium text-white">Winner</span>
                        )}
                        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-1.5 pb-1 pt-4 text-[10px] text-white">{c.modelLabel}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {compare && (
                <div className="mt-5">
                  <label htmlFor="try-compare-with" className="text-xs font-medium text-neutral-500">Compare against</label>
                  <select
                    id="try-compare-with"
                    value={compareWith}
                    onChange={(e) => setCompareWith(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-sm"
                  >
                    {TIMELINE.filter((v) => v.id !== currentId).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <dl className="mt-5 space-y-1.5 border-t border-neutral-100 pt-4 text-xs">
                <div className="flex justify-between"><dt className="text-neutral-500">Model</dt><dd className="font-medium">{current.modelLabel}</dd></div>
                <div className="flex justify-between"><dt className="text-neutral-500">Quality check</dt><dd className="font-medium">{current.qc === null ? "Not scored" : current.qc.toFixed(2)}</dd></div>
                <div className="flex justify-between"><dt className="text-neutral-500">Cost</dt><dd className="font-medium tabular-nums">{usd(current.costUsd)}</dd></div>
                <div className="flex justify-between"><dt className="text-neutral-500">Created</dt><dd className="font-medium">{/* Fixed locale and zone: the server and every browser print the same text (no hydration mismatch). */}
                  {new Date(current.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}</dd></div>
              </dl>
            </aside>
          </div>
        </div>
        <p className="mt-3 text-xs text-white/40">{EXAMPLE_NOTE}</p>
      </div>
    </section>
  );
}
