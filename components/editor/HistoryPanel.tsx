"use client";

import {
  Sliders, Spline, Droplets, Scissors, Sparkles, RotateCcw, Image as ImageIcon, Pencil,
  CornerDownRight,
} from "lucide-react";
import type { HistoryKind, HistoryStep } from "@/hooks/useHistory";

const ICON: Record<HistoryKind, typeof Sliders> = {
  original: ImageIcon,
  basic: Sliders,
  curve: Spline,
  hsl: Droplets,
  mask: Scissors,
  preset: Sparkles,
  reset: RotateCcw,
  edit: Pencil,
};

/**
 * Linear edit-history list. Shows every committed change as a labeled,
 * icon-tagged step on a vertical rail (oldest at top). The current step is
 * highlighted; clicking any step jumps the recipe to that state, and steps
 * below the current one are the redoable future.
 */
export function HistoryPanel({
  timeline,
  position,
  onJump,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: {
  timeline: HistoryStep[];
  position: number;
  onJump: (index: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}) {
  const edits = timeline.length - 1; // steps past "Original"

  return (
    <div className="text-xs">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[11px] font-medium text-neutral-400">
          Edit history <span className="text-neutral-600">· {edits} step{edits !== 1 ? "s" : ""}</span>
        </p>
        <div className="flex gap-1">
          <button type="button" onClick={onUndo} disabled={!canUndo} title="Undo (⌘Z)"
            className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:border-neutral-500 disabled:opacity-30">Undo</button>
          <button type="button" onClick={onRedo} disabled={!canRedo} title="Redo (⇧⌘Z)"
            className="rounded-md border border-neutral-700 px-2 py-1 text-[11px] text-neutral-300 hover:border-neutral-500 disabled:opacity-30">Redo</button>
        </div>
      </div>

      <ol className="relative flex flex-col">
        {/* connecting rail */}
        <span className="absolute bottom-3 left-[15px] top-3 w-px bg-neutral-800" aria-hidden />
        {timeline.map((step) => {
          const Icon = ICON[step.kind] ?? Pencil;
          const isPresent = step.index === position;
          const isFuture = step.index > position;
          return (
            <li key={step.index} className="relative">
              <button
                type="button"
                onClick={() => onJump(step.index)}
                className={`group flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors ${
                  isPresent ? "bg-cerion-accent/15" : "hover:bg-neutral-800/60"
                }`}
              >
                <span
                  className={`z-10 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isPresent
                      ? "border-cerion-accent bg-cerion-accent text-white"
                      : isFuture
                        ? "border-neutral-800 bg-neutral-900 text-neutral-600"
                        : "border-neutral-700 bg-neutral-800 text-neutral-300 group-hover:border-neutral-500"
                  }`}
                >
                  <Icon className="h-3 w-3" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`truncate ${isPresent ? "font-medium text-cerion-accent" : isFuture ? "text-neutral-600" : "text-neutral-300"}`}>
                    {step.label}
                  </span>
                </span>
                {isPresent && (
                  <span className="shrink-0 rounded-full bg-cerion-accent px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white">now</span>
                )}
                {isFuture && (
                  <CornerDownRight className="h-3 w-3 shrink-0 text-neutral-700 group-hover:text-neutral-500" />
                )}
              </button>
            </li>
          );
        })}
      </ol>

      {edits === 0 && (
        <p className="mt-3 rounded-lg border border-neutral-800 bg-neutral-900/60 p-2.5 text-[11px] text-neutral-500">
          No edits yet — adjust a slider, paint a mask, or apply a preset and each step lists here. Click any step to jump back to it.
        </p>
      )}
    </div>
  );
}
