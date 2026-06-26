"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import type { LoopStatus } from "@/hooks/useGenerateLoop";
import { resolutionLabel, shortModelName } from "@/lib/ui/modelLabel";
import { formatQcScore, isFiniteNumber } from "@/lib/ui/formatNumber";
import { unprojectPoint } from "@/lib/canvas/projection";
import { ImageAnalysisPanel } from "./ImageAnalysisPanel";
import { BrandThinking } from "@/components/ui/BrandThinking";

// Phrases the generation overlay cycles through, Bitcount-typed.
const GENERATING_PHRASES = [
  "Reading your brief",
  "Sketching geometry",
  "Balancing light",
  "Refining materials",
  "Rendering revision",
];

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const STEP = 0.25;

function statusStyle(status: RenderVersion["status"]): string {
  switch (status) {
    case "approved":  return "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300";
    case "failed":    return "bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300";
    case "generating":return "bg-cerion-accent/15 text-cerion-accent dark:bg-cerion-accent/50 dark:text-cerion-accent";
    default:          return "bg-neutral-100 text-neutral-600 dark:bg-[#2a2a2a] dark:text-neutral-300";
  }
}

// Main render preview — pinch/wheel/drag zoom+pan, metadata strip below.
export function RenderViewport({
  current,
  status,
  onImageError,
  overlay,
  onPointerImageMove,
}: {
  current?: RenderVersion;
  status: LoopStatus;
  onImageError?: () => void;
  // Rendered over the image area (outside the transform itself) but handed the live
  // zoom/pan transform, so it can project image-space anchors (e.g. comment pins) to the
  // correct on-screen position every frame — pins stay glued to image content, stay a
  // constant size, and hide when panned off-image.
  overlay?: (view: { scale: number; offset: { x: number; y: number } }) => React.ReactNode;
  // Reports the pointer position over the image in IMAGE space (fractions 0..1, unprojected
  // through the current zoom/pan) so live cursors map onto the same image point for every
  // collaborator regardless of how each has zoomed/panned.
  onPointerImageMove?: (x: number, y: number) => void;
}) {
  const isGenerating = status === "generating";
  const hasImage = !!current?.signedUrl;

  // Zoom + pan
  const [scale, setScale]     = useState(1);
  const [offset, setOffset]   = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  // Image load states (error recovery + loading shimmer)
  const [imgLoading, setImgLoading]     = useState(false);
  const [imgLoadError, setImgLoadError] = useState(false);
  const [naturalSize, setNaturalSize]   = useState<{ w: number; h: number } | null>(null);

  const pinchRef       = useRef<{ dist: number; startScale: number } | null>(null);
  const dragRef        = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const singleTouchRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const hasTriedRefresh      = useRef(false);
  const isFirstVersionRender = useRef(true);

  const clamp = (n: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

  // Derived state: reset zoom/pan when the selected version changes (during render avoids set-state-in-effect).
  const [prevVersionId, setPrevVersionId] = useState<string | undefined>(current?.id);
  if (current?.id !== prevVersionId) {
    setPrevVersionId(current?.id);
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    setNaturalSize(null);
  }

  // Ref mutation on version change (not allowed during render, must be in an effect).
  useLayoutEffect(() => { dragRef.current = null; }, [current?.id]);

  // Show loading shimmer when version or signed URL changes (handles re-sign case).
  useEffect(() => {
    if (!current?.signedUrl) return;
    if (isFirstVersionRender.current) { isFirstVersionRender.current = false; return; }
    setImgLoading(true);
    setImgLoadError(false);
    hasTriedRefresh.current = false;
  }, [current?.id, current?.signedUrl]);

  const handleImgLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    setImgLoading(false);
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (w && h) setNaturalSize({ w, h });
  }, []);
  const handleImgError = useCallback(() => {
    setImgLoading(false);
    setImgLoadError(true);
    if (!hasTriedRefresh.current) {
      hasTriedRefresh.current = true;
      onImageError?.();
    }
  }, [onImageError]);

  // ── Pointer drag (setPointerCapture = smooth even when cursor leaves element) ──
  // Read offset via ref so the callback stays stable (no offset in deps).
  const offsetRef = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => { offsetRef.current = offset; }, [offset]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return; // touch handled by onTouchStart
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: offsetRef.current.x, oy: offsetRef.current.y };
    setIsDragging(true);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !dragRef.current) return;
    setOffset({
      x: dragRef.current.ox + e.clientX - dragRef.current.sx,
      y: dragRef.current.oy + e.clientY - dragRef.current.sy,
    });
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    dragRef.current = null;
    setIsDragging(false);
  }, []);

  // ── Scroll / pinch to zoom (cursor-aware, native + non-passive) ───────────
  // A React onWheel listener is passive, so preventDefault() can't stop the browser from
  // pinch-zooming the whole page. Bind a native non-passive listener instead, and use a
  // smooth multiplicative (exponential) step so trackpad pinch feels natural.
  const zoomRef  = useRef<HTMLDivElement>(null);
  const scaleRef = useRef(1);
  useLayoutEffect(() => { scaleRef.current = scale; }, [scale]);

  useEffect(() => {
    const el = zoomRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      // Block the page from scrolling/zooming while the pointer is over the canvas.
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left - rect.width  / 2;
      const cy = e.clientY - rect.top  - rect.height / 2;
      // ctrlKey === trackpad pinch (small deltas, needs more gain); plain wheel is coarser.
      const intensity = e.ctrlKey ? 0.012 : 0.0025;
      const factor = Math.exp(-e.deltaY * intensity);
      const s = scaleRef.current;
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor));
      if (next === s) return;
      setScale(next);
      setOffset((prev) => ({
        x: prev.x * (next / s) + cx * (1 - next / s),
        y: prev.y * (next / s) + cy * (1 - next / s),
      }));
    };
    el.addEventListener("wheel", onWheelNative, { passive: false });
    return () => el.removeEventListener("wheel", onWheelNative);
  }, []);

  // Report pointer position over the image in IMAGE space (unproject the current view) so
  // teammate cursors land on the same image point regardless of each viewer's zoom/pan.
  const onImageMouseMove = useCallback((e: React.MouseEvent) => {
    if (!onPointerImageMove) return;
    const el = zoomRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = unprojectPoint(e.clientX - r.left, e.clientY - r.top, {
      scale: scaleRef.current, offset: offsetRef.current, width: r.width, height: r.height,
    });
    onPointerImageMove(p.x, p.y);
  }, [onPointerImageMove]);

  // ── Double-click to toggle 2× zoom ────────────────────────────────────────
  const onDoubleClick = useCallback(() => {
    if (scale > 1) { setScale(1); setOffset({ x: 0, y: 0 }); }
    else           { setScale(2); }
  }, [scale]);

  // ── Touch: pinch-zoom + single-finger pan when zoomed ─────────────────────
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale: scale };
      singleTouchRef.current = null;
    } else if (e.touches.length === 1 && scale > 1) {
      singleTouchRef.current = {
        sx: e.touches[0].clientX, sy: e.touches[0].clientY, ox: offset.x, oy: offset.y,
      };
      pinchRef.current = null;
    }
  }, [scale, offset]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      setScale(clamp(pinchRef.current.startScale * (Math.hypot(dx, dy) / pinchRef.current.dist)));
    } else if (e.touches.length === 1 && singleTouchRef.current) {
      setOffset({
        x: singleTouchRef.current.ox + e.touches[0].clientX - singleTouchRef.current.sx,
        y: singleTouchRef.current.oy + e.touches[0].clientY - singleTouchRef.current.sy,
      });
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null;
    singleTouchRef.current = null;
    if (scale < 1.05) { setScale(1); setOffset({ x: 0, y: 0 }); }
  }, [scale]);

  const displayModel = shortModelName(current?.model_used);
  const qcScore = isFiniteNumber(current?.qc_score) ? current.qc_score : null;
  const qcLabel = qcScore != null ? formatQcScore(qcScore) : null;

  const showOverlay  = isGenerating || imgLoading || imgLoadError;
  const overlayLabel = isGenerating  ? { text: "Generating your revision…", sub: "~10–15s" }
                     : imgLoadError  ? { text: "Refreshing image…", sub: null }
                     : null;

  const imgCls = `h-full w-full object-contain transition-opacity duration-200 ${
    imgLoadError ? "opacity-0" : isGenerating ? "opacity-75" : "opacity-100"
  }`;
  const containerCursor = isDragging ? "cursor-grabbing" : "cursor-grab";

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={zoomRef}
        onMouseMove={onImageMouseMove}
        className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl border border-neutral-200 shadow-sm ${hasImage ? "bg-black" : "bg-neutral-100"}`}
        style={naturalSize
          ? { aspectRatio: `${naturalSize.w} / ${naturalSize.h}`, maxHeight: "75vh" }
          : { minHeight: "16rem" }}
      >

        {hasImage ? (
          <div
            className={`flex h-full w-full select-none items-center justify-center overflow-hidden ${containerCursor}`}
            style={{ touchAction: scale > 1 ? "none" : "pan-y", willChange: "transform" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onDoubleClick={onDoubleClick}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.signedUrl}
              alt="current render"
              className={imgCls}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                transformOrigin: "center center",
                willChange: "transform",
              }}
              draggable={false}
              onLoad={handleImgLoad}
              onError={handleImgError}
            />
          </div>
        ) : (
          <div className="flex max-w-xs flex-col items-center gap-2 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-200/80 text-lg text-neutral-400">◻</div>
            <p className="text-sm font-medium text-neutral-600">No render yet</p>
            <p className="text-xs leading-relaxed text-neutral-500">
              Describe a change below and hit Generate — your first version will appear here.
            </p>
          </div>
        )}

        {/* Overlay (comment pins, etc.) — lives over the image box but outside the transform;
            it receives the live transform and projects image-space anchors itself. */}
        {hasImage && overlay?.({ scale, offset })}

        {/* Shimmer overlay: generating / loading transition / error recovery */}
        {showOverlay && (
          <div className="pointer-events-none absolute inset-0 rounded-xl" aria-hidden>
            <div className="absolute inset-0 bg-white/25" />
            <div className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/50 to-transparent bg-[length:200%_100%]" />
            {overlayLabel && (
              <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-1 bg-gradient-to-t from-white/85 to-transparent pb-4 pt-12">
                {isGenerating ? (
                  <>
                    <BrandThinking phrases={GENERATING_PHRASES} className="text-base text-cerion-ink" />
                    {overlayLabel.sub && <span className="text-xs text-neutral-500">{overlayLabel.sub}</span>}
                  </>
                ) : (
                  <p className="text-sm font-medium text-neutral-700">{overlayLabel.text}</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Zoom / pan controls */}
        {hasImage && !isGenerating && !imgLoadError && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 p-1 text-white backdrop-blur-sm">
            <button type="button" aria-label="Zoom out"
              onClick={() => setScale((s) => clamp(s - STEP))} disabled={scale <= MIN_SCALE}
              className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none transition-colors hover:bg-white/15 disabled:opacity-30">−</button>
            <span className="w-9 text-center text-[11px] tabular-nums">{Math.round(scale * 100)}%</span>
            <button type="button" aria-label="Zoom in"
              onClick={() => setScale((s) => clamp(s + STEP))} disabled={scale >= MAX_SCALE}
              className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none transition-colors hover:bg-white/15 disabled:opacity-30">+</button>
            {scale > 1 && (
              <button type="button" onClick={() => { setScale(1); setOffset({ x: 0, y: 0 }); }}
                className="ml-0.5 rounded-full px-2 text-[11px] transition-colors hover:bg-white/15">Fit</button>
            )}
            <a href={current.signedUrl} download
              className="ml-0.5 rounded-full px-2 py-1.5 text-[11px] transition-colors hover:bg-white/15">Download</a>
          </div>
        )}

        {/* Hint shown at 100% so user discovers double-click / scroll */}
        {hasImage && scale === 1 && !isGenerating && !showOverlay && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center" aria-hidden>
            <span className="rounded-full bg-black/30 px-2.5 py-0.5 text-[10px] text-white/70 backdrop-blur-sm">
              scroll or double-click to zoom · drag to pan
            </span>
          </div>
        )}
      </div>

      {/* Metadata strip */}
      {hasImage && current && (
        <div className="flex flex-wrap items-center gap-2 px-0.5 text-[11px] text-neutral-500">
          <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${statusStyle(current.status)}`}>
            {current.status}
          </span>
          {current.source === "compare" && (
            <span className={`rounded-full px-2 py-0.5 font-medium ${current.is_winner ? "bg-cerion-accent/15 text-cerion-accent dark:bg-cerion-accent/50 dark:text-cerion-accent" : "bg-neutral-100 text-neutral-500 dark:bg-[#2a2a2a] dark:text-neutral-300"}`}>
              ⇄ compare{current.is_winner ? " · winner" : ""}
            </span>
          )}
          {current.source === "board" && (
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-200">⊞ board</span>
          )}
          {current.source === "final" && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">final</span>
          )}
          {displayModel && (
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600 dark:bg-[#2a2a2a] dark:text-neutral-300">{displayModel}</span>
          )}
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600 dark:bg-[#2a2a2a] dark:text-neutral-300">
            {resolutionLabel(current.resolution)}
          </span>
          {qcLabel && qcScore != null && (
            <span className="ml-auto flex items-center gap-1 font-medium text-neutral-600">
              QC
              <span className={
                qcScore >= 0.75 ? "text-emerald-600 dark:text-emerald-400"
                  : qcScore > 0 ? "text-amber-600 dark:text-amber-400"
                  : "text-neutral-400"
              }>
                {qcLabel}
              </span>
            </span>
          )}
        </div>
      )}

      {/* Image analysis — live histogram + declared render specs */}
      {hasImage && current?.signedUrl && !isGenerating && (
        <ImageAnalysisPanel current={current} signedUrl={current.signedUrl} />
      )}
    </div>
  );
}
