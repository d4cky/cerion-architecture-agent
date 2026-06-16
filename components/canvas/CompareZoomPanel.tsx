"use client";
/* eslint-disable react-hooks/set-state-in-effect -- intentional reset-on-version-change effect */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";

export type PanelView = { scale: number; offset: { x: number; y: number } };

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.25;

type ImgSize = { w: number; h: number };

// Module-level cache: natural dimensions keyed by version id. Populated as images load,
// read by the slider's aspect-mismatch detection.
const sizeByVersionId = new Map<string, ImgSize>();

export function cacheImageSize(versionId: string, w: number, h: number) {
  if (w && h) sizeByVersionId.set(versionId, { w, h });
}

export function sizeFor(versionId: string): ImgSize | null {
  return sizeByVersionId.get(versionId) ?? null;
}

function probeCached(url: string): ImgSize | null {
  const img = new Image();
  img.src = url;
  if (img.complete && img.naturalWidth > 0) {
    return { w: img.naturalWidth, h: img.naturalHeight };
  }
  return null;
}

const clamp = (n: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

// Single zoomable/pannable image panel. `view`/`onViewChange` make it controlled so two
// panels can share one transform in linked side-by-side mode.
export function CompareZoomPanel({
  version,
  label,
  maxHeight = "100%",
  fillHeight = false,
  view,
  onViewChange,
}: {
  version: RenderVersion;
  label: string;
  maxHeight?: string;
  fillHeight?: boolean;
  view?: PanelView;
  onViewChange?: (v: PanelView) => void;
}) {
  const controlled = view !== undefined && onViewChange !== undefined;
  const [localView, setLocalView] = useState<PanelView>({ scale: 1, offset: { x: 0, y: 0 } });
  const current = controlled ? (view as PanelView) : localView;
  const currentRef = useRef(current);
  useLayoutEffect(() => { currentRef.current = current; }, [current]);

  const setView = useCallback(
    (next: PanelView) => {
      if (controlled) onViewChange!(next);
      else setLocalView(next);
    },
    [controlled, onViewChange],
  );

  const [ready, setReady] = useState(() => !!(version.signedUrl && probeCached(version.signedUrl)));
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!controlled) setLocalView({ scale: 1, offset: { x: 0, y: 0 } });
  }, [version.id, controlled]);

  const onLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
      cacheImageSize(version.id, w, h);
      setReady(true);
    },
    [version.id],
  );

  const onWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const v = currentRef.current;
      const rect = e.currentTarget.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width / 2;
      const cy = e.clientY - rect.top - rect.height / 2;
      const next = clamp(v.scale * factor);
      const ratio = next / v.scale;
      setView({
        scale: next,
        offset: { x: v.offset.x * ratio + cx * (1 - ratio), y: v.offset.y * ratio + cy * (1 - ratio) },
      });
    },
    [setView],
  );

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || currentRef.current.scale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: currentRef.current.offset.x, oy: currentRef.current.offset.y };
    setDragging(true);
  }, []);

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragRef.current) return;
      const d = dragRef.current;
      setView({
        scale: currentRef.current.scale,
        offset: { x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy },
      });
    },
    [setView],
  );

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
    setDragging(false);
  }, []);

  const setScale = useCallback(
    (s: number) => setView({ scale: clamp(s), offset: s <= 1 ? { x: 0, y: 0 } : currentRef.current.offset }),
    [setView],
  );
  const reset = useCallback(() => setView({ scale: 1, offset: { x: 0, y: 0 } }), [setView]);

  const zoomed = current.scale > 1;

  return (
    <div
      className={`relative ${fillHeight ? "h-full" : ""} w-full select-none overflow-hidden rounded-xl bg-neutral-950`}
      style={{ minHeight: fillHeight ? undefined : maxHeight, maxHeight }}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onDoubleClick={() => (zoomed ? reset() : setScale(2))}
    >
      {version.signedUrl && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={version.signedUrl}
          alt={label}
          decoding="async"
          className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-100 ${
            ready ? "opacity-100" : "opacity-0"
          } ${dragging ? "cursor-grabbing" : zoomed ? "cursor-grab" : ""}`}
          style={{ transform: `translate(${current.offset.x}px, ${current.offset.y}px) scale(${current.scale})`, transformOrigin: "center center" }}
          draggable={false}
          onLoad={onLoad}
        />
      )}

      <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white backdrop-blur-sm">
        {label}
      </span>

      <div className="absolute right-2 top-2 z-20 flex items-center gap-0.5 rounded-full bg-black/55 p-0.5 text-white backdrop-blur-sm">
        <button type="button" aria-label="Zoom out" onClick={() => setScale(current.scale - ZOOM_STEP)} disabled={current.scale <= MIN_SCALE} className="flex h-8 w-8 items-center justify-center rounded-full text-base hover:bg-white/15 disabled:opacity-30">−</button>
        <span className="w-9 text-center text-[11px] tabular-nums">{Math.round(current.scale * 100)}%</span>
        <button type="button" aria-label="Zoom in" onClick={() => setScale(current.scale + ZOOM_STEP)} disabled={current.scale >= MAX_SCALE} className="flex h-8 w-8 items-center justify-center rounded-full text-base hover:bg-white/15 disabled:opacity-30">+</button>
        {zoomed && <button type="button" onClick={reset} className="ml-0.5 rounded-full px-2 text-[11px] hover:bg-white/15">Fit</button>}
      </div>

      {!ready && (
        <div className="pointer-events-none absolute left-3 bottom-3 z-10 rounded bg-black/60 px-2 py-1 text-[10px] text-white/70">
          Loading…
        </div>
      )}
    </div>
  );
}
