"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";

export type PanelView = { scale: number; offset: { x: number; y: number } };

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.25;

export type ImgSize = { w: number; h: number };
const sizeByVersionId = new Map<string, ImgSize>();

export function cacheImageSize(versionId: string, w: number, h: number) {
  if (w && h) sizeByVersionId.set(versionId, { w, h });
}

export function sizeFor(versionId: string): ImgSize | null {
  return sizeByVersionId.get(versionId) ?? null;
}

export function probeCached(url: string): ImgSize | null {
  const img = new Image();
  img.src = url;
  if (img.complete && img.naturalWidth > 0) {
    return { w: img.naturalWidth, h: img.naturalHeight };
  }
  return null;
}

// Single zoomable image panel — independent viewer per photo in side-by-side mode.
export function CompareZoomPanel({
  version,
  label,
  maxHeight = "72vh",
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
  const url = version.signedUrl ?? "";
  const controlled = view !== undefined && onViewChange !== undefined;

  const [localScale, setLocalScale] = useState(1);
  const [localOffset, setLocalOffset] = useState({ x: 0, y: 0 });
  const [ready, setReady] = useState(() => !!probeCached(url));
  const [naturalSize, setNaturalSize] = useState<ImgSize | null>(
    () => sizeFor(version.id) ?? probeCached(url),
  );
  const [isDragging, setIsDragging] = useState(false);

  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const pinchRef = useRef<{ dist: number; startScale: number } | null>(null);
  const touchRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);

  const scale = controlled ? view.scale : localScale;
  const offset = controlled ? view.offset : localOffset;

  const clamp = (n: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

  const setScale = useCallback((next: number | ((s: number) => number)) => {
    const resolved = typeof next === "function" ? next(scale) : next;
    const clamped = clamp(resolved);
    if (controlled) onViewChange!({ scale: clamped, offset });
    else setLocalScale(clamped);
  }, [controlled, onViewChange, offset, scale]);

  const setOffset = useCallback((next: { x: number; y: number } | ((o: { x: number; y: number }) => { x: number; y: number })) => {
    const resolved = typeof next === "function" ? next(offset) : next;
    if (controlled) onViewChange!({ scale, offset: resolved });
    else setLocalOffset(resolved);
  }, [controlled, onViewChange, offset, scale]);

  const resetView = useCallback(() => {
    if (controlled) onViewChange!({ scale: 1, offset: { x: 0, y: 0 } });
    else { setLocalScale(1); setLocalOffset({ x: 0, y: 0 }); }
  }, [controlled, onViewChange]);

  useLayoutEffect(() => { offsetRef.current = offset; }, [offset]);

  useLayoutEffect(() => {
    const cached = probeCached(url);
    if (cached) {
      cacheImageSize(version.id, cached.w, cached.h);
      setNaturalSize(cached);
      setReady(true);
      return;
    }
    setReady(false);
    setNaturalSize(sizeFor(version.id));
  }, [url, version.id]);

  const onLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    cacheImageSize(version.id, w, h);
    if (w && h) setNaturalSize({ w, h });
    setReady(true);
  }, [version.id]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || scale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: offsetRef.current.x, oy: offsetRef.current.y };
    setIsDragging(true);
  }, [scale]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.ox + e.clientX - dragRef.current.sx,
      y: dragRef.current.oy + e.clientY - dragRef.current.sy,
    });
  }, [setOffset]);

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;
    setScale((s) => {
      const next = clamp(s * factor);
      setOffset((prev) => ({
        x: prev.x * (next / s) + cx * (1 - next / s),
        y: prev.y * (next / s) + cy * (1 - next / s),
      }));
      return next;
    });
  }, [setOffset, setScale]);

  const onDoubleClick = useCallback(() => {
    if (scale > 1) resetView();
    else setScale(2);
  }, [resetView, scale, setScale]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale: scale };
      touchRef.current = null;
    } else if (e.touches.length === 1 && scale > 1) {
      touchRef.current = { sx: e.touches[0].clientX, sy: e.touches[0].clientY, ox: offset.x, oy: offset.y };
      pinchRef.current = null;
    }
  }, [offset, scale]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      setScale(clamp(pinchRef.current.startScale * (Math.hypot(dx, dy) / pinchRef.current.dist)));
    } else if (e.touches.length === 1 && touchRef.current) {
      setOffset({
        x: touchRef.current.ox + e.touches[0].clientX - touchRef.current.sx,
        y: touchRef.current.oy + e.touches[0].clientY - touchRef.current.sy,
      });
    }
  }, [setOffset, setScale]);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null;
    touchRef.current = null;
    if (scale < 1.05) resetView();
  }, [resetView, scale]);

  const cursorCls = isDragging ? "cursor-grabbing" : scale > 1 ? "cursor-grab" : "";

  return (
    <div className={`flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-white/10 bg-neutral-950 ${fillHeight ? "h-full min-h-0" : ""}`}>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
        <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/55">{label}</span>
        <div className="flex items-center gap-1 rounded-full bg-black/40 p-0.5 text-white">
          <button
            type="button"
            aria-label={`Zoom out ${label}`}
            onClick={() => setScale((s) => clamp(s - ZOOM_STEP))}
            disabled={scale <= MIN_SCALE}
            className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30"
          >
            −
          </button>
          <span className="w-9 text-center text-[10px] tabular-nums">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            aria-label={`Zoom in ${label}`}
            onClick={() => setScale((s) => clamp(s + ZOOM_STEP))}
            disabled={scale >= MAX_SCALE}
            className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30"
          >
            +
          </button>
          {scale > 1 && (
            <button type="button" onClick={resetView} className="rounded-full px-1.5 text-[10px] hover:bg-white/15">
              Fit
            </button>
          )}
        </div>
      </div>

      <div
        className={`relative flex flex-1 items-center justify-center overflow-hidden bg-black ${cursorCls} ${fillHeight ? "min-h-0" : ""}`}
        style={{
          touchAction: scale > 1 ? "none" : "pan-y",
          ...(fillHeight
            ? { height: "100%", maxHeight }
            : naturalSize
              ? { aspectRatio: `${naturalSize.w} / ${naturalSize.h}`, maxHeight }
              : { minHeight: "12rem", maxHeight }),
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={label}
          decoding="async"
          loading="eager"
          fetchPriority="high"
          className={`h-full w-full object-contain transition-opacity duration-100 ${ready ? "opacity-100" : "opacity-0"}`}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transformOrigin: "center center",
          }}
          draggable={false}
          onLoad={onLoad}
        />

        {!ready && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-neutral-950" aria-hidden>
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
          </div>
        )}

        {ready && scale === 1 && (
          <div className="pointer-events-none absolute inset-x-0 bottom-1.5 flex justify-center" aria-hidden>
            <span className="rounded-full bg-black/40 px-2 py-0.5 text-[9px] text-white/50">scroll to zoom this panel</span>
          </div>
        )}
      </div>
    </div>
  );
}
