"use client";

import { useCallback, useEffect, useState } from "react";
import type { SharedRender } from "@/app/api/share/[token]/route";

export default function ShareGallery({ renders, allowDownload }: { renders: SharedRender[]; allowDownload: boolean }) {
  const [index, setIndex] = useState<number | null>(null);

  const open = (i: number) => setIndex(i);
  const close = useCallback(() => setIndex(null), []);
  const go = useCallback(
    (dir: -1 | 1) => setIndex((i) => (i == null ? i : (i + dir + renders.length) % renders.length)),
    [renders.length],
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {renders.map((r, i) => (
          <figure key={r.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
            <button type="button" onClick={() => open(i)} className="block w-full cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.signedUrl} alt={r.title ?? "Render"} className="w-full object-cover transition-transform duration-200 hover:scale-[1.01]" />
            </button>
            <figcaption className="flex items-center justify-between gap-2 p-4 text-sm">
              <span className="truncate font-medium text-neutral-800">{r.title ?? "Render"}</span>
              <span className="shrink-0 text-xs text-neutral-400">Click to zoom</span>
            </figcaption>
          </figure>
        ))}
      </div>

      {index != null && (
        <Lightbox
          key={renders[index].id}
          render={renders[index]}
          allowDownload={allowDownload}
          hasNav={renders.length > 1}
          position={`${index + 1} / ${renders.length}`}
          onClose={close}
          onPrev={() => go(-1)}
          onNext={() => go(1)}
        />
      )}
    </>
  );
}

function Lightbox({
  render,
  allowDownload,
  hasNav,
  position,
  onClose,
  onPrev,
  onNext,
}: {
  render: SharedRender;
  allowDownload: boolean;
  hasNav: boolean;
  position: string;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
}) {
  // Remounted per image (keyed by id in the parent), so transform starts fresh.
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const zoomBy = useCallback((d: number) => {
    setScale((s) => {
      const next = Math.min(5, Math.max(1, +(s + d).toFixed(2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  // Keyboard: Esc close, arrows navigate, +/- zoom.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasNav) onPrev();
      else if (e.key === "ArrowRight" && hasNav) onNext();
      else if (e.key === "+" || e.key === "=") zoomBy(0.5);
      else if (e.key === "-") zoomBy(-0.5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext, hasNav, zoomBy]);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 0.3 : -0.3);
  };

  // Drag to pan when zoomed in.
  const startPan = (e: React.PointerEvent) => {
    if (scale <= 1) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    const o0 = offset;
    const move = (ev: PointerEvent) => setOffset({ x: o0.x + (ev.clientX - sx), y: o0.y + (ev.clientY - sy) });
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-sm" role="dialog" aria-modal="true">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <span className="truncate text-sm font-medium">{render.title ?? "Render"}</span>
        <div className="flex items-center gap-2 text-sm">
          <span className="hidden tabular-nums text-white/60 sm:inline">{position}</span>
          <button type="button" onClick={() => zoomBy(-0.5)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-lg hover:bg-white/20" aria-label="Zoom out">−</button>
          <span className="w-12 text-center tabular-nums text-white/70">{Math.round(scale * 100)}%</span>
          <button type="button" onClick={() => zoomBy(0.5)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-lg hover:bg-white/20" aria-label="Zoom in">+</button>
          {allowDownload && (
            <a href={render.signedUrl} download target="_blank" rel="noopener noreferrer" className="ml-1 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/20">Download</a>
          )}
          <button type="button" onClick={onClose} className="ml-1 flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-lg hover:bg-white/20" aria-label="Close">✕</button>
        </div>
      </div>

      {/* Stage */}
      <div className="relative flex-1 overflow-hidden" onWheel={onWheel} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {hasNav && (
          <>
            <button type="button" onClick={onPrev} className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20" aria-label="Previous">‹</button>
            <button type="button" onClick={onNext} className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20" aria-label="Next">›</button>
          </>
        )}
        <div className="flex h-full w-full items-center justify-center p-4 sm:p-10">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={render.signedUrl}
            alt={render.title ?? "Render"}
            draggable={false}
            onPointerDown={startPan}
            onDoubleClick={() => (scale > 1 ? (setScale(1), setOffset({ x: 0, y: 0 })) : zoomBy(1))}
            style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, cursor: scale > 1 ? "grab" : "zoom-in" }}
            className="max-h-full max-w-full select-none rounded-lg shadow-2xl transition-transform duration-100"
          />
        </div>
      </div>
      <p className="pb-3 text-center text-[11px] text-white/40">Scroll or use +/− to zoom · double-click to toggle · drag to pan{hasNav ? " · ← → to browse" : ""}</p>
    </div>
  );
}
