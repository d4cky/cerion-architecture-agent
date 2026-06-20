"use client";

import type { Adjustments } from "@/lib/editor/types";
import { EditorSlider } from "./EditorSlider";

const BASIC: { key: keyof Adjustments; label: string; min?: number; max?: number }[] = [
  { key: "temperature", label: "Temperature" },
  { key: "tint", label: "Tint" },
  { key: "exposure", label: "Exposure" },
  { key: "contrast", label: "Contrast" },
  { key: "highlights", label: "Highlights" },
  { key: "shadows", label: "Shadows" },
  { key: "whites", label: "Whites" },
  { key: "blacks", label: "Blacks" },
  { key: "vibrance", label: "Vibrance" },
  { key: "saturation", label: "Saturation" },
  { key: "hue", label: "Hue", min: -180, max: 180 },
];

export function AdjustmentsPanel({
  value,
  onChange,
  onCommit,
}: {
  value: Adjustments;
  onChange: (next: Adjustments) => void;
  onCommit: (label?: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {BASIC.map((f) => (
        <EditorSlider
          key={f.key}
          label={f.label}
          value={value[f.key]}
          min={f.min}
          max={f.max}
          onChange={(v) => onChange({ ...value, [f.key]: v })}
          onCommit={() => onCommit(`${f.label} ${value[f.key] > 0 ? "+" : ""}${value[f.key]}`)}
        />
      ))}
    </div>
  );
}
