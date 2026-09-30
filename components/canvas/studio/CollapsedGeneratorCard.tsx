"use client";

import { shortModelName } from "@/lib/ui/modelLabel";
import { truncatePrompt, type ImageGenerator } from "@/lib/studio/generatorCard";

/** A generator in the list that isn't being edited: name, models, status, quick Run. */
export function CollapsedGeneratorCard({
  generator,
  index,
  modelIds,
  badge,
  hasResults,
  isBusy,
  runBlocked = false,
  onOpen,
  onRun,
}: {
  generator: ImageGenerator;
  index: number;
  modelIds: string[];
  badge: { label: string; cls: string };
  hasResults: boolean;
  isBusy: boolean;
  /** Today's budget can't admit a run (server-computed usage). */
  runBlocked?: boolean;
  onOpen: () => void;
  onRun: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="group flex w-full cursor-pointer items-start gap-3 rounded-xl border border-neutral-200 bg-white p-3 text-left transition-colors hover:border-neutral-300 hover:bg-neutral-50"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-xs font-semibold text-neutral-600 group-hover:bg-neutral-200">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-neutral-900">{generator.name}</span>
          <span className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600">
            {modelIds.length > 1 ? `Compare ${modelIds.length}` : shortModelName(modelIds[0])}
          </span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${badge.cls}`}>
            {badge.label}
          </span>
          {hasResults && (
            <span className="text-[10px] font-medium text-emerald-600">Has results</span>
          )}
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-neutral-500">{truncatePrompt(generator.prompt)}</p>
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRun();
        }}
        disabled={isBusy || runBlocked || !generator.prompt.trim()}
        title={
          runBlocked
            ? "Today's budget is used up"
            : !generator.prompt.trim()
              ? "Add a prompt to run"
              : "Quick generate"
        }
        className="shrink-0 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-35"
      >
        Run
      </button>
    </div>
  );
}
