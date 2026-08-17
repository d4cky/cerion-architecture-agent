"use client";

import Link from "next/link";
import { styleModels, type SavedStyle } from "@/lib/studio/styleLibrary";
import { shortModelName } from "@/lib/ui/modelLabel";
import type { ImageGenerator } from "@/lib/studio/generatorCard";

/** Cross-project style library (persisted in localStorage) — applies to the active generator. */
export function StyleLibrary({
  generator,
  styles,
  savingStyle,
  styleName,
  isBusy,
  onStartSave,
  onCancelSave,
  onStyleNameChange,
  onSave,
  onApply,
  onDelete,
}: {
  generator: ImageGenerator;
  styles: SavedStyle[];
  savingStyle: boolean;
  styleName: string;
  isBusy: boolean;
  onStartSave: () => void;
  onCancelSave: () => void;
  onStyleNameChange: (name: string) => void;
  onSave: () => void;
  onApply: (style: SavedStyle) => void;
  onDelete: (styleId: string) => void;
}) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-neutral-800">Styles</p>
          <p className="text-[11px] text-neutral-500">Generation presets (framing, geometry &amp; model) — applies to “{generator.name}”</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link href="/styles" className="text-[11px] font-medium text-neutral-500 hover:text-neutral-800 hover:underline">Manage →</Link>
          {!savingStyle && (
            <button type="button" onClick={onStartSave} className="min-h-[32px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100">
              + Save current
            </button>
          )}
        </div>
      </div>

      {savingStyle && (
        <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white p-2">
          <input
            autoFocus
            value={styleName}
            onChange={(e) => onStyleNameChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") onSave(); if (e.key === "Escape") onCancelSave(); }}
            placeholder="Style name"
            maxLength={40}
            className="h-8 flex-1 rounded-lg border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
          />
          <button type="button" onClick={onSave} disabled={!styleName.trim()} className="h-8 rounded-lg bg-neutral-900 px-2.5 text-xs font-medium text-white disabled:opacity-40">Save</button>
          <button type="button" onClick={onCancelSave} className="h-8 rounded-lg border border-neutral-200 px-2 text-xs text-neutral-500">Cancel</button>
          <span className="hidden text-[10px] text-neutral-400 sm:inline">captures output, geometry &amp; model</span>
        </div>
      )}

      {styles.length === 0 && !savingStyle ? (
        <p className="text-[11px] text-neutral-400">Save the current output, geometry lock &amp; model as a reusable preset, or build one in the <Link href="/styles" className="underline hover:text-neutral-700">Style library</Link>.</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {styles.map((s) => (
            <span key={s.id} className="group inline-flex items-center overflow-hidden rounded-lg border border-neutral-200 bg-white">
              <button type="button" disabled={isBusy} onClick={() => onApply(s)} title={styleModels(s).length ? `Apply · ${styleModels(s).map(shortModelName).join(", ")}` : "Apply style"} className="min-h-[32px] px-2.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-900 hover:text-white disabled:opacity-50">
                {s.name}
              </button>
              <button type="button" onClick={() => onDelete(s.id)} aria-label={`Delete ${s.name}`} title="Delete" className="px-1.5 text-[11px] text-neutral-300 hover:text-red-500">✕</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
