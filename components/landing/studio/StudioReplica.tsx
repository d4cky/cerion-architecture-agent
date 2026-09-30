"use client";

import { MessageSquare, Pencil, Users } from "lucide-react";
import { CerionMark } from "@/components/brand/CerionMark";
import { BrandThinking } from "@/components/ui/BrandThinking";
import { UsageBricks } from "@/components/usage/UsageBricks";
import { WORKFLOW_MODES, WORKFLOW_ORDER } from "@/lib/studio/modeConfig";
import { DUSK_CANDIDATES, SESSION, TIMELINE, byId } from "@/lib/landing/session";
import { VIEWPORT, WINDOW, type ShowcaseState } from "@/lib/landing/showcase";
import { RenderImage } from "./RenderImage";

/**
 * The Cerion project page, rebuilt at a fixed 1280×800 in the product's own classes, rendering a
 * ShowcaseState. Layout numbers match TARGETS/VIEWPORT in lib/landing/showcase.ts (the cursor aims
 * at them).
 *
 * Presentational only: no fetching, no product hooks — safe to render anywhere on the public site.
 */
const ASIDE = { x: 864, w: 400 };
const MODELS = ["Nano Banana Pro", "Seedream 4.5", "Ideogram v2"];

const usd = (n: number) => `$${n.toFixed(2)}`;

function QcChip({ qc }: { qc: number | null }) {
  if (qc === null) {
    return <span className="rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white/80 backdrop-blur-sm">Unscored</span>;
  }
  return (
    <span className="flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">
      QC {qc.toFixed(2)}
    </span>
  );
}

function Layer({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`absolute ${className}`} style={style}>
      {children}
    </div>
  );
}

export function StudioReplica({ s }: { s: ShowcaseState }) {
  const left = 1 - s.spentUsd / s.capUsd;
  const renders = Math.floor((s.capUsd - s.spentUsd) / 0.03);
  const current = s.currentVersion ? byId(s.currentVersion) : null;
  const visibleTimeline = TIMELINE.slice(0, s.versions);

  return (
    <div
      className="relative select-none overflow-hidden rounded-[14px] bg-neutral-50 font-sans text-neutral-900 antialiased shadow-[0_40px_120px_-20px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
      style={{ width: WINDOW.width, height: WINDOW.height }}
      aria-hidden
    >
      {/* Browser chrome: it's a website — the studio runs in a tab. */}
      <div className="absolute inset-x-0 top-0 flex h-9 items-center gap-3 border-b border-neutral-200 bg-[#ececec] px-3.5">
        <div className="flex gap-1.5">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840]" />
        </div>
        <div className="mx-auto flex h-6 w-[440px] items-center justify-center gap-1.5 rounded-md bg-white/80 text-[11px] text-neutral-500">
          <span className="text-neutral-400">🔒</span> architect-loop.vercel.app/projects/ea84c054
        </div>
        <div className="w-12" />
      </div>

      {/* App header */}
      <div className="absolute inset-x-0 top-9 h-[3px] bg-cerion-accent" />
      <div className="absolute inset-x-0 flex h-12 items-center justify-between border-b border-neutral-200 bg-white/90 px-4" style={{ top: 39 }}>
        <div className="flex items-center gap-2 text-cerion-ink">
          <CerionMark size={26} tone="light" />
          <span className="font-display text-lg leading-none">Cerion</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`flex h-9 items-center gap-2 rounded-full border bg-white px-3 text-xs font-medium tabular-nums transition-colors ${
              s.usageOpen ? "border-cerion-accent text-cerion-ink" : "border-neutral-200 text-neutral-700"
            }`}
          >
            <UsageBricks remainingFraction={left} state="ok" count={8} />
            {usd(s.capUsd - s.spentUsd)} left
          </span>
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white">N</span>
        </div>
      </div>

      {/* Project nav */}
      <div className="absolute inset-x-0 flex h-12 items-center gap-3 border-b border-neutral-200/80 bg-white/90 px-4" style={{ top: 87 }}>
        <span className="rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700">← Dashboard</span>
        <div>
          <p className="text-sm font-semibold text-neutral-950">{SESSION.project.title}</p>
          <p className="text-xs text-neutral-500">{SESSION.project.workflow}</p>
        </div>
      </div>

      {/* Preview card */}
      <Layer className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm" style={{ left: 16, top: 151, width: 832, height: 534 }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-neutral-400">Preview</p>
            <p className="truncate text-lg font-semibold tracking-tight text-neutral-950">{s.previewTitle}</p>
          </div>
          <div className="flex items-center gap-2 text-neutral-700">
            <span className="flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium"><Users className="h-4 w-4" /> Share</span>
            <span className="flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium"><MessageSquare className="h-4 w-4" /> Comment</span>
            <span className="flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium"><Pencil className="h-4 w-4" /> Edit</span>
          </div>
        </div>
      </Layer>

      {/* Viewport */}
      <Layer className="overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100" style={{ left: VIEWPORT.x, top: VIEWPORT.y, width: VIEWPORT.w, height: VIEWPORT.h }}>
        {!s.baseId && !s.nextId && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="rounded-full bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-400 shadow-sm">
              {SESSION.project.workflow}
            </span>
            <p className="max-w-xs text-sm text-neutral-500">No image needed — describe the building and generate the first version.</p>
          </div>
        )}
        {s.baseId && <RenderImage id={s.baseId} alt={byId(s.baseId).title} className="absolute inset-0" />}
        {s.nextId && <RenderImage id={s.nextId} alt={byId(s.nextId).title} reveal={s.reveal} className="absolute inset-0" />}
        {s.compare !== null && (
          <>
            {/* Before/after: v1 on the left of the handle, the latest on the right. */}
            <div className="absolute inset-0" style={{ clipPath: `inset(0 ${100 - s.compare * 100}% 0 0)` }}>
              <RenderImage id={TIMELINE[0].id} alt={TIMELINE[0].title} className="absolute inset-0" />
            </div>
            <div className="absolute inset-y-0 w-[2px] bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.15)]" style={{ left: `${s.compare * 100}%` }}>
              <span className="absolute left-1/2 top-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-xs font-bold text-neutral-700 shadow-md">⇆</span>
            </div>
            <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">v1</span>
            <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">v4</span>
          </>
        )}
        {s.qc !== undefined && s.compare === null && (
          <div className="absolute right-3 top-3">
            <QcChip qc={s.qc} />
          </div>
        )}
        {current && s.compare === null && (
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
            {current.label} · {current.modelLabel}
          </span>
        )}
      </Layer>

      {/* Approve / enhance */}
      <Layer className="flex flex-col gap-2 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm" style={{ left: 16, top: 697, width: 832, height: 88 }}>
        <p className="text-xs font-medium text-neutral-500">Approve the drafts you&apos;d stand behind — they train your practice&apos;s style model.</p>
        <div className="flex gap-2">
          <span className="flex h-9 flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white text-sm font-medium">Approve draft</span>
          <span className="flex h-9 flex-1 items-center justify-center rounded-xl bg-cerion-accent text-sm font-medium text-white">Enhance to 4K</span>
        </div>
      </Layer>

      {/* Sidebar: Create / History */}
      <div className="absolute flex rounded-xl border border-neutral-200 bg-neutral-100 p-1" style={{ left: ASIDE.x, top: 151, width: ASIDE.w, height: 40 }}>
        {(["create", "history"] as const).map((t) => (
          <span
            key={t}
            className={`flex flex-1 items-center justify-center rounded-lg text-sm font-medium capitalize transition-colors ${
              s.tab === t ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500"
            }`}
          >
            {t}
            {t === "history" && s.versions > 0 && (
              <span className="ml-1.5 rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold">{s.versions}</span>
            )}
          </span>
        ))}
      </div>

      {s.tab === "create" ? (
        <Layer className="overflow-hidden rounded-2xl border-2 border-neutral-900 bg-white shadow-sm" style={{ left: ASIDE.x, top: 203, width: ASIDE.w, height: 440 }}>
          <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50 px-4 py-2.5">
            <div>
              <p className="text-sm font-semibold text-neutral-900">Image 1</p>
              <p className="text-[11px] text-neutral-500">≈ {usd(s.runningModel?.includes("+") ? 0.18 : 0.15)} per run</p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ring-1 ring-inset ${s.running ? "bg-amber-50 text-amber-700 ring-amber-200" : "bg-neutral-50 text-neutral-600 ring-neutral-200"}`}>
              {s.running ? "Running" : "Ready"}
            </span>
          </div>
          <div className="space-y-3 p-4">
            <div>
              <p className="mb-1.5 text-xs font-medium text-neutral-700">Workflow</p>
              <div className="grid grid-cols-2 gap-1.5">
                {WORKFLOW_ORDER.map((k) => {
                  const on = k === "text_to_image" && s.workflowSelected;
                  return (
                    <span
                      key={k}
                      className={`truncate rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                        on ? "bg-neutral-900 text-white" : "border border-neutral-200 bg-white text-neutral-700"
                      }`}
                    >
                      {WORKFLOW_MODES[k].label}
                    </span>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-neutral-700">Prompt</p>
              <div className="h-[104px] overflow-hidden rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[13px] leading-relaxed text-neutral-900">
                {s.typed || <span className="text-neutral-400">e.g. Modern glass tower at golden hour, warm marble lobby…</span>}
                {s.caret && <span className="ml-0.5 inline-block w-[0.5ch] animate-caret text-cerion-accent">▮</span>}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MODELS.map((m) => {
                const on = s.runningModel ? s.runningModel.includes(m) : m === "Nano Banana Pro";
                return (
                  <span key={m} className={`rounded-lg px-2.5 py-1 text-[11px] font-medium ${on ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-600"}`}>
                    {on ? "✓ " : ""}{m}
                  </span>
                );
              })}
            </div>
            <span className="flex h-11 items-center justify-center rounded-xl bg-neutral-900 text-sm font-semibold text-white">
              {s.running ? "Generating…" : "Generate image"}
            </span>
            <div className="h-9 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600">
              {s.running && s.runningModel ? (
                <BrandThinking phrases={[`${s.runningModel} running`]} className="text-sm text-cerion-ink" />
              ) : s.qc !== undefined && current ? (
                <span className="text-emerald-700">Result ready · {current.modelLabel}</span>
              ) : (
                <span className="text-neutral-400">Results appear here</span>
              )}
            </div>
          </div>
        </Layer>
      ) : (
        <Layer className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm" style={{ left: ASIDE.x, top: 203, width: ASIDE.w, height: 440 }}>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-neutral-500">Version control</p>
              <p className="mt-0.5 text-[10px] text-neutral-400">Base image + generated revisions</p>
            </div>
            <span className="rounded-full bg-cerion-accent/10 px-2.5 py-0.5 text-[10px] font-semibold text-cerion-accent">{s.versions} generated</span>
          </div>
          <ul className="space-y-1.5">
            {visibleTimeline.map((v, i) => (
              <li
                key={v.id}
                className={`flex items-center gap-3 rounded-lg border p-1.5 ${v.id === s.currentVersion ? "border-neutral-900 bg-neutral-50" : "border-neutral-200"}`}
                style={{ marginLeft: Math.min(i, 2) * 14 }}
              >
                <RenderImage id={v.id} alt={v.title} thumb className="h-12 w-20 shrink-0 rounded-md" />
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-neutral-900">{v.label} · {v.title}</p>
                  <p className="text-[11px] text-neutral-500">
                    {v.modelLabel} · {v.qc === null ? "unscored" : `QC ${v.qc.toFixed(2)}`}
                    {v.batch ? " · compared" : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Layer>
      )}

      {/* Compare run: two real candidates side by side, the winner promoted into the viewport. */}
      {s.candidates > 0.001 && (
        <Layer className="pointer-events-none" style={{ left: 0, top: 0, width: WINDOW.width, height: WINDOW.height }}>
          {DUSK_CANDIDATES.map((c, i) => {
            const winner = i === 0;
            const baseX = 120 + i * 420;
            const x = winner ? baseX + (VIEWPORT.x - baseX) * s.promote : baseX;
            const y = winner ? 250 + (VIEWPORT.y - 250) * s.promote : 250 + s.promote * 40;
            const w = winner ? 380 + (VIEWPORT.w - 380) * s.promote : 380;
            return (
              <div
                key={c.id}
                className="absolute overflow-hidden rounded-xl border bg-white shadow-2xl"
                style={{
                  left: x,
                  top: y,
                  width: w,
                  height: (w * 9) / 16,
                  opacity: winner ? s.candidates : s.candidates * (1 - s.promote),
                  borderColor: winner ? "#059669" : "#e5e5e5",
                }}
              >
                <RenderImage id={c.id} alt={`${c.title} — ${c.modelLabel}`} className="absolute inset-0" />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-6 text-xs text-white">
                  <span className="font-medium">{c.modelLabel}</span>
                  {winner ? (
                    <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold">QC {c.qc?.toFixed(2)} · Best</span>
                  ) : (
                    <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px]">Unscored</span>
                  )}
                </div>
              </div>
            );
          })}
        </Layer>
      )}

      {/* Usage meter popover — the same panel the app header opens. */}
      {s.usageOpen && (
        <Layer className="w-[300px] animate-fade-scale-in overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-2xl" style={{ right: 16, top: 84 }}>
          <div className="border-b border-neutral-100 px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-neutral-400">Today</span>
              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-600">Studio plan</span>
            </div>
            <p className="mt-2 font-display text-2xl leading-none text-cerion-ink tabular-nums">
              {usd(s.capUsd - s.spentUsd)}
              <span className="ml-1.5 font-sans text-xs font-normal text-neutral-500">left of {usd(s.capUsd)}</span>
            </p>
            <UsageBricks remainingFraction={left} state="ok" count={20} className="mt-3" />
          </div>
          <dl className="space-y-1.5 px-4 py-3 text-xs">
            <div className="flex justify-between"><dt className="text-neutral-500">Spent today</dt><dd className="font-medium tabular-nums">{usd(s.spentUsd)}</dd></div>
            <div className="flex justify-between"><dt className="text-neutral-500">Standard renders left</dt><dd className="font-medium tabular-nums">≈ {renders}</dd></div>
            <div className="flex justify-between"><dt className="text-neutral-500">Resets</dt><dd className="font-medium">at midnight UTC</dd></div>
          </dl>
        </Layer>
      )}

      {/* Cursor */}
      {s.cursor.visible && (
        <div
          className="pointer-events-none absolute left-0 top-0 z-50"
          style={{ transform: `translate3d(${s.cursor.x}px, ${s.cursor.y}px, 0)` }}
        >
          <svg width="22" height="26" viewBox="0 0 22 26" className={`-translate-x-[3px] -translate-y-[2px] drop-shadow-md transition-transform duration-150 ${s.cursor.down ? "scale-90" : ""}`}>
            <path d="M2 2 L2 21 L7 16.5 L10.5 24 L14 22.5 L10.6 15.2 L17.5 15.2 Z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          {s.cursor.down && <span className="absolute -left-3 -top-3 h-7 w-7 animate-ping rounded-full bg-cerion-accent/40 motion-reduce:hidden" />}
        </div>
      )}
    </div>
  );
}
