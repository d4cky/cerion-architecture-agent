"use client";

import { useState } from "react";
import type { HslBand, HslShifts } from "@/lib/editor/types";
import { HSL_BANDS, HSL_BAND_HUES, HSL_BAND_LABELS } from "@/lib/editor/types";
import { EditorSlider } from "./EditorSlider";

const SWATCH: Record<HslBand, string> = {
  red: "#e5484d", orange: "#f76808", yellow: "#ffe629", green: "#46a758",
  aqua: "#10b3b3", blue: "#3e63dd", purple: "#8e4ec6", magenta: "#e93d82",
};

export function HslPanel({
  value,
  onChange,
  onCommit,
}: {
  value: HslShifts;
  onChange: (next: HslShifts) => void;
  onCommit: () => void;
}) {
  const [band, setBand] = useState<HslBand>("red");
  const shift = value[band];
  const set = (k: "h" | "s" | "l", v: number) =>
    onChange({ ...value, [band]: { ...shift, [k]: v } });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-1.5">
        {HSL_BANDS.map((b) => {
          const touched = value[b].h !== 0 || value[b].s !== 0 || value[b].l !== 0;
          return (
            <button
              key={b}
              type="button"
              title={HSL_BAND_LABELS[b]}
              onClick={() => setBand(b)}
              style={{ background: SWATCH[b] }}
              className={`h-6 w-6 rounded-full transition-all ${
                band === b ? "ring-2 ring-white ring-offset-2 ring-offset-neutral-900" : ""
              } ${touched ? "" : "opacity-70"}`}
            >
              {touched && <span className="block h-1 w-1 rounded-full bg-white/90 mx-auto" />}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-neutral-500" style={{ color: SWATCH[band] }}>
        {HSL_BAND_LABELS[band]} ({HSL_BAND_HUES[band]}°)
      </p>
      <EditorSlider label="Hue" value={shift.h} onChange={(v) => set("h", v)} onCommit={onCommit} />
      <EditorSlider label="Saturation" value={shift.s} onChange={(v) => set("s", v)} onCommit={onCommit} />
      <EditorSlider label="Luminance" value={shift.l} onChange={(v) => set("l", v)} onCommit={onCommit} />
    </div>
  );
}
