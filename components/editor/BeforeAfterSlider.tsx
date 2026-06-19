"use client";

import { useRef, useState } from "react";

/**
 * Draggable wipe between the unedited original (left) and the edited result
 * (right). Mirrors the canvas CompareSlider interaction but works on two plain
 * image URLs so it can sit over the editor's live output.
 */
export function BeforeAfterSlider({
  beforeUrl,
  afterUrl,
}: {
  beforeUrl: string;
  afterUrl: string;
}) {
  const [pos, setPos] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const move = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos(Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)));
  };

  const imgStyle: React.CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "contain",
  };

  return (
    <div
      ref={ref}
      className="relative h-full w-full select-none overflow-hidden"
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        move(e.clientX);
      }}
      onPointerMove={(e) => dragging.current && move(e.clientX)}
      onPointerUp={() => (dragging.current = false)}
    >
      {/* After (edited) underneath */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={afterUrl} alt="Edited" style={imgStyle} draggable={false} />
      {/* Before (original) clipped on top */}
      <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={beforeUrl} alt="Original" style={imgStyle} draggable={false} />
      </div>

      <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white">Original</span>
      <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white">Edited</span>

      <div className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]" style={{ left: `${pos}%` }} />
      <div
        className="absolute top-1/2 z-30 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-neutral-950 text-sm text-white shadow-lg"
        style={{ left: `${pos}%` }}
      >
        ⇄
      </div>
    </div>
  );
}
