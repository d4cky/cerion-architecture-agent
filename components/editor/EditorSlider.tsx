"use client";

import { RotateCcw } from "lucide-react";

/** Labeled slider with numeric readout + double-click/reset-to-default. */
export function EditorSlider({
  label,
  value,
  min = -100,
  max = 100,
  step = 1,
  defaultValue = 0,
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
  onChange: (v: number) => void;
  onCommit?: () => void;
}) {
  const changed = value !== defaultValue;
  return (
    <div className="group">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-neutral-400">{label}</span>
        <div className="flex items-center gap-1">
          <span className={changed ? "tabular-nums text-neutral-200" : "tabular-nums text-neutral-500"}>
            {value > 0 ? `+${value}` : value}
          </span>
          {changed && (
            <button
              type="button"
              title="Reset"
              onClick={() => {
                onChange(defaultValue);
                onCommit?.();
              }}
              className="text-neutral-600 opacity-0 transition-opacity hover:text-neutral-300 group-hover:opacity-100"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={() => onCommit?.()}
        onDoubleClick={() => {
          onChange(defaultValue);
          onCommit?.();
        }}
        className="editor-range mt-1 w-full"
      />
    </div>
  );
}
