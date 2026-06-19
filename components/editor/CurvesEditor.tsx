"use client";

import { useRef, useState } from "react";
import type { CurveChannel, CurvePoint, Curves } from "@/lib/editor/types";
import { curveToLut } from "@/lib/editor/curve";
import { identityCurve } from "@/lib/editor/recipe";

const SIZE = 220;
const CHANNELS: { key: CurveChannel; label: string; color: string }[] = [
  { key: "rgb", label: "RGB", color: "#e5e5e5" },
  { key: "r", label: "Red", color: "#e5484d" },
  { key: "g", label: "Green", color: "#46a758" },
  { key: "b", label: "Blue", color: "#3e63dd" },
];

export function CurvesEditor({
  value,
  onChange,
  onCommit,
}: {
  value: Curves;
  onChange: (next: Curves) => void;
  onCommit: () => void;
}) {
  const [channel, setChannel] = useState<CurveChannel>("rgb");
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const points = value[channel];

  const toSvg = (p: CurvePoint) => ({ x: p.x * SIZE, y: (1 - p.y) * SIZE });
  const fromEvent = (e: React.PointerEvent): CurvePoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = 1 - (e.clientY - rect.top) / rect.height;
    return { x: clamp01(x), y: clamp01(y) };
  };

  const setPoints = (pts: CurvePoint[]) =>
    onChange({ ...value, [channel]: [...pts].sort((a, b) => a.x - b.x) });

  // Smooth path through the LUT for an accurate preview of the actual transfer fn.
  const lut = curveToLut(points);
  let path = "";
  for (let i = 0; i < SIZE; i++) {
    const t = i / (SIZE - 1);
    const idx = Math.round(t * 255);
    const y = (1 - lut[idx]) * SIZE;
    path += `${i === 0 ? "M" : "L"}${(t * SIZE).toFixed(1)},${y.toFixed(1)} `;
  }

  const onBgDown = (e: React.PointerEvent) => {
    // Click on empty area adds a new point.
    if ((e.target as Element).tagName === "circle") return;
    const p = fromEvent(e);
    const next = [...points, p].sort((a, b) => a.x - b.x);
    setPoints(next);
    const idx = next.findIndex((q) => q.x === p.x && q.y === p.y);
    setDragIdx(idx);
    (e.target as Element).setPointerCapture?.(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    if (dragIdx === null) return;
    const p = fromEvent(e);
    const next = points.map((q, i) => (i === dragIdx ? p : q));
    // Endpoints stay pinned to x=0 / x=1.
    if (dragIdx === 0) next[0] = { x: 0, y: p.y };
    if (dragIdx === points.length - 1) next[points.length - 1] = { x: 1, y: p.y };
    onChange({ ...value, [channel]: next });
  };

  const onUp = () => {
    if (dragIdx !== null) {
      setPoints(points);
      onCommit();
    }
    setDragIdx(null);
  };

  const removePoint = (i: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (i === 0 || i === points.length - 1) return; // keep endpoints
    setPoints(points.filter((_, idx) => idx !== i));
    onCommit();
  };

  const channelColor = CHANNELS.find((c) => c.key === channel)!.color;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        {CHANNELS.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setChannel(c.key)}
            className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
              channel === c.key ? "bg-neutral-700 text-white" : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            {c.label}
          </button>
        ))}
        <button
          type="button"
          title="Reset channel"
          onClick={() => {
            setPoints(identityCurve());
            onCommit();
          }}
          className="ml-auto text-[11px] text-neutral-500 hover:text-neutral-300"
        >
          Reset
        </button>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="aspect-square w-full touch-none rounded-lg border border-neutral-700 bg-neutral-950"
        onPointerDown={onBgDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
      >
        {/* grid */}
        {[0.25, 0.5, 0.75].map((g) => (
          <g key={g} stroke="#ffffff14" strokeWidth={1}>
            <line x1={g * SIZE} y1={0} x2={g * SIZE} y2={SIZE} />
            <line x1={0} y1={g * SIZE} x2={SIZE} y2={g * SIZE} />
          </g>
        ))}
        <line x1={0} y1={SIZE} x2={SIZE} y2={0} stroke="#ffffff22" strokeWidth={1} />
        <path d={path} fill="none" stroke={channelColor} strokeWidth={2} />
        {points.map((p, i) => {
          const s = toSvg(p);
          return (
            <circle
              key={i}
              cx={s.x}
              cy={s.y}
              r={6}
              fill={channelColor}
              stroke="#000"
              strokeWidth={1}
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                setDragIdx(i);
                (e.target as Element).setPointerCapture?.(e.pointerId);
              }}
              onDoubleClick={(e) => removePoint(i, e)}
            />
          );
        })}
      </svg>
      <p className="text-[10px] text-neutral-600">Click to add · drag to move · double-click a point to remove</p>
    </div>
  );
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
