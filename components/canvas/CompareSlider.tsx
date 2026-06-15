"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import { CompareZoomPanel, cacheImageSize, probeCached, sizeFor, type ImgSize, type PanelView } from "@/components/canvas/CompareZoomPanel";

export type CompareFitMode = "contain" | "side-by-side";
export type CompareZoomMode = "independent" | "linked";

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.25;
const ASPECT_MISMATCH_THRESHOLD = 0.025;

function aspectsDiffer(a: ImgSize, b: ImgSize): boolean {
  const r1 = a.w / a.h;
  const r2 = b.w / b.h;
  return Math.abs(r1 - r2) / Math.max(r1, r2) > ASPECT_MISMATCH_THRESHOLD;
}

function sliderImgStyle(objectFit: "contain" | "cover"): React.CSSProperties {
  return { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit };
}

export function detectAspectMismatch(leftId: string, rightId: string): boolean {
  const a = sizeFor(leftId);
  const b = sizeFor(rightId);
  if (!a || !b) return false;
  return aspectsDiffer(a, b);
}

/**
 * Reactive aspect-mismatch check. The size cache fills in asynchronously as images load,
 * so this preloads both and re-renders once their dimensions are known — otherwise the
 * caller (e.g. the Slider toggle) would read a stale "ratios match" before they're measured.
 */
export function useAspectMismatch(
  leftId: string,
  leftUrl: string | undefined,
  rightId: string,
  rightUrl: string | undefined,
): boolean {
  const [, bump] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const ensure = (id: string, url?: string) => {
      if (!url || sizeFor(id)) return;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        cacheImageSize(id, img.naturalWidth, img.naturalHeight);
        bump((n) => n + 1);
      };
      img.src = url;
    };
    ensure(leftId, leftUrl);
    ensure(rightId, rightUrl);
    return () => { cancelled = true; };
  }, [leftId, leftUrl, rightId, rightUrl]);
  return detectAspectMismatch(leftId, rightId);
}

// Split slider with zoom/pan, or two independent panels in side-by-side mode.
export function CompareSlider({
  left,
  right,
  leftLabel,
  rightLabel,
  position,
  onPositionChange,
  fitMode,
  zoomMode = "independent",
  maxHeight = "72vh",
  fillContainer = false,
  className = "",
  interactive = true,
  zoomable = false,
}: {
  left: RenderVersion;
  right: RenderVersion;
  leftLabel: string;
  rightLabel: string;
  position: number;
  onPositionChange: (n: number) => void;
  fitMode: CompareFitMode;
  zoomMode?: CompareZoomMode;
  maxHeight?: string;
  fillContainer?: boolean;
  className?: string;
  interactive?: boolean;
  zoomable?: boolean;
}) {
  const isSideBySide = fitMode === "side-by-side";

  // ── Side-by-side: two separate panels ─────────────────────────────────────
  const [linkedView, setLinkedView] = useState<PanelView>({ scale: 1, offset: { x: 0, y: 0 } });

  useEffect(() => {
    setLinkedView({ scale: 1, offset: { x: 0, y: 0 } });
  }, [left.id, right.id, zoomMode]);

  if (isSideBySide) {
    const linked = zoomMode === "linked";
    return (
      <div
        className={`grid h-full min-h-0 w-full grid-cols-1 gap-3 sm:grid-cols-2 ${className}`}
        style={{ minHeight: maxHeight }}
      >
        <CompareZoomPanel
          version={left}
          label={leftLabel}
          maxHeight={maxHeight}
          fillHeight
          view={linked ? linkedView : undefined}
          onViewChange={linked ? setLinkedView : undefined}
        />
        <CompareZoomPanel
          version={right}
          label={rightLabel}
          maxHeight={maxHeight}
          fillHeight
          view={linked ? linkedView : undefined}
          onViewChange={linked ? setLinkedView : undefined}
        />
      </div>
    );
  }

  return (
    <SliderCompare
      left={left}
      right={right}
      leftLabel={leftLabel}
      rightLabel={rightLabel}
      position={position}
      onPositionChange={onPositionChange}
      fitMode={fitMode}
      zoomMode={zoomMode}
      maxHeight={maxHeight}
      fillContainer={fillContainer}
      className={className}
      interactive={interactive}
      zoomable={zoomable}
    />
  );
}

// Slider overlay mode — progressive per-side loading, no full-screen wait.
function SliderCompare({
  left,
  right,
  leftLabel,
  rightLabel,
  position,
  onPositionChange,
  fitMode,
  zoomMode,
  maxHeight,
  fillContainer,
  className,
  interactive,
  zoomable,
}: {
  left: RenderVersion;
  right: RenderVersion;
  leftLabel: string;
  rightLabel: string;
  position: number;
  onPositionChange: (n: number) => void;
  fitMode: CompareFitMode;
  zoomMode: CompareZoomMode;
  maxHeight: string;
  fillContainer: boolean;
  className: string;
  interactive: boolean;
  zoomable: boolean;
}) {
  const linked = zoomMode === "linked";

  const [leftReady, setLeftReady] = useState(() => !!(left.signedUrl && probeCached(left.signedUrl)));
  const [rightReady, setRightReady] = useState(() => !!(right.signedUrl && probeCached(right.signedUrl)));
  const [linkedScale, setLinkedScale] = useState(1);
  const [linkedOffset, setLinkedOffset] = useState({ x: 0, y: 0 });
  const [leftScale, setLeftScale] = useState(1);
  const [leftOffset, setLeftOffset] = useState({ x: 0, y: 0 });
  const [rightScale, setRightScale] = useState(1);
  const [rightOffset, setRightOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragSide, setDragSide] = useState<"left" | "right" | null>(null);
  const [isSliderDragging, setIsSliderDragging] = useState(false);

  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const sliderRef = useRef<{ startX: number; startPos: number; rectW: number } | null>(null);
  const pinchRef = useRef<{ dist: number; startScale: number; side: "left" | "right" | "linked" } | null>(null);
  const touchRef = useRef<{ sx: number; sy: number; ox: number; oy: number; side: "left" | "right" } | null>(null);
  const linkedOffsetRef = useRef({ x: 0, y: 0 });
  const leftOffsetRef = useRef({ x: 0, y: 0 });
  const rightOffsetRef = useRef({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);

  const clamp = (n: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

  const resetLinked = useCallback(() => {
    setLinkedScale(1);
    setLinkedOffset({ x: 0, y: 0 });
  }, []);

  const resetLeft = useCallback(() => {
    setLeftScale(1);
    setLeftOffset({ x: 0, y: 0 });
  }, []);

  const resetRight = useCallback(() => {
    setRightScale(1);
    setRightOffset({ x: 0, y: 0 });
  }, []);

  const resetAll = useCallback(() => {
    resetLinked();
    resetLeft();
    resetRight();
  }, [resetLinked, resetLeft, resetRight]);

  useLayoutEffect(() => { linkedOffsetRef.current = linkedOffset; }, [linkedOffset]);
  useLayoutEffect(() => { leftOffsetRef.current = leftOffset; }, [leftOffset]);
  useLayoutEffect(() => { rightOffsetRef.current = rightOffset; }, [rightOffset]);

  /** Which half of the slider is under the pointer — used for independent zoom/pan. */
  const sideAt = useCallback((clientX: number): "left" | "right" => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return "left";
    const pct = ((clientX - rect.left) / rect.width) * 100;
    return pct < position ? "left" : "right";
  }, [position]);

  const applyWheelZoom = useCallback((
    side: "left" | "right" | "linked",
    e: React.WheelEvent,
  ) => {
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;

    if (side === "linked") {
      setLinkedScale((s) => {
        const next = clamp(s * factor);
        setLinkedOffset((prev) => ({
          x: prev.x * (next / s) + cx * (1 - next / s),
          y: prev.y * (next / s) + cy * (1 - next / s),
        }));
        return next;
      });
      return;
    }

    const setSideScale = side === "left" ? setLeftScale : setRightScale;
    const setSideOffset = side === "left" ? setLeftOffset : setRightOffset;
    setSideScale((s) => {
      const next = clamp(s * factor);
      setSideOffset((prev) => ({
        x: prev.x * (next / s) + cx * (1 - next / s),
        y: prev.y * (next / s) + cy * (1 - next / s),
      }));
      return next;
    });
  }, []);

  // Only mark not-ready when URL is not already cached — avoids flash on picker change.
  useLayoutEffect(() => {
    const url = left.signedUrl ?? "";
    const cached = url ? probeCached(url) : null;
    if (cached) {
      cacheImageSize(left.id, cached.w, cached.h);
      setLeftReady(true);
    } else {
      setLeftReady(false);
    }
  }, [left.id, left.signedUrl]);

  useLayoutEffect(() => {
    const url = right.signedUrl ?? "";
    const cached = url ? probeCached(url) : null;
    if (cached) {
      cacheImageSize(right.id, cached.w, cached.h);
      setRightReady(true);
    } else {
      setRightReady(false);
    }
  }, [right.id, right.signedUrl]);

  useEffect(() => { resetAll(); }, [left.id, right.id, fitMode, zoomMode, resetAll]);

  const leftSize = sizeFor(left.id);
  const rightSize = sizeFor(right.id);

  const onLeftLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    cacheImageSize(left.id, w, h);
    setLeftReady(true);
  }, [left.id]);

  const onRightLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    cacheImageSize(right.id, w, h);
    setRightReady(true);
  }, [right.id]);

  // The slider only runs for matching aspect ratios, so the frame is the shared aspect and
  // both images fill it exactly. Linked zoom needs identical framing, so both cover instead.
  const frameSrc = leftSize ?? rightSize;
  const containerAspect = frameSrc ? `${frameSrc.w} / ${frameSrc.h}` : null;

  const imgStyle = sliderImgStyle(linked ? "cover" : "contain");

  const layerTransform = (s: number, o: { x: number; y: number }): React.CSSProperties | undefined =>
    zoomable && !linked
      ? { transform: `translate(${o.x}px, ${o.y}px) scale(${s})`, transformOrigin: "center center" }
      : undefined;

  // Apply the same transform directly on each image layer (not a shared wrapper).
  const linkedLayerTransform: React.CSSProperties | undefined = linked && zoomable
    ? { transform: `translate(${linkedOffset.x}px, ${linkedOffset.y}px) scale(${linkedScale})`, transformOrigin: "center center" }
    : undefined;

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!zoomable || e.pointerType !== "mouse" || isSliderDragging) return;
    const side = sideAt(e.clientX);
    const activeScale = linked ? linkedScale : side === "left" ? leftScale : rightScale;
    if (activeScale <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ox = linked ? linkedOffsetRef.current.x : side === "left" ? leftOffsetRef.current.x : rightOffsetRef.current.x;
    const oy = linked ? linkedOffsetRef.current.y : side === "left" ? leftOffsetRef.current.y : rightOffsetRef.current.y;
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox, oy };
    setDragSide(linked ? null : side);
    setIsDragging(true);
  }, [zoomable, isSliderDragging, linked, linkedScale, leftScale, rightScale, sideAt]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const nx = dragRef.current.ox + e.clientX - dragRef.current.sx;
    const ny = dragRef.current.oy + e.clientY - dragRef.current.sy;
    if (linked) setLinkedOffset({ x: nx, y: ny });
    else if (dragSide === "left") setLeftOffset({ x: nx, y: ny });
    else if (dragSide === "right") setRightOffset({ x: nx, y: ny });
  }, [linked, dragSide]);

  const onSliderPointerMove = useCallback((e: React.PointerEvent) => {
    if (!sliderRef.current) return;
    const dx = e.clientX - sliderRef.current.startX;
    const delta = (dx / sliderRef.current.rectW) * 100;
    onPositionChange(Math.min(100, Math.max(0, sliderRef.current.startPos + delta)));
  }, [onPositionChange]);

  const onPointerUp = useCallback(() => {
    dragRef.current = null;
    setDragSide(null);
    setIsDragging(false);
  }, []);

  const onSliderPointerUp = useCallback(() => {
    sliderRef.current = null;
    setIsSliderDragging(false);
  }, []);

  const onSliderPointerDown = useCallback((e: React.PointerEvent) => {
    if (!interactive) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sliderRef.current = { startX: e.clientX, startPos: position, rectW: rect.width };
    setIsSliderDragging(true);
  }, [interactive, position]);

  const onWheel = useCallback((e: React.WheelEvent) => {
    if (!zoomable) return;
    e.preventDefault();
    applyWheelZoom(linked ? "linked" : sideAt(e.clientX), e);
  }, [zoomable, linked, sideAt, applyWheelZoom]);

  const onDoubleClick = useCallback((e: React.MouseEvent) => {
    if (!zoomable) return;
    if (linked) {
      if (linkedScale > 1) resetLinked();
      else setLinkedScale(2);
      return;
    }
    const side = sideAt(e.clientX);
    if (side === "left") {
      if (leftScale > 1) resetLeft();
      else setLeftScale(2);
    } else {
      if (rightScale > 1) resetRight();
      else setRightScale(2);
    }
  }, [zoomable, linked, linkedScale, leftScale, rightScale, sideAt, resetLinked, resetLeft, resetRight]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (!zoomable) return;
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const side = linked ? "linked" : sideAt((e.touches[0].clientX + e.touches[1].clientX) / 2);
      const startScale = linked ? linkedScale : side === "left" ? leftScale : rightScale;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale, side };
      touchRef.current = null;
    } else if (e.touches.length === 1) {
      const side = sideAt(e.touches[0].clientX);
      const activeScale = linked ? linkedScale : side === "left" ? leftScale : rightScale;
      if (activeScale > 1) {
        const ox = linked ? linkedOffset.x : side === "left" ? leftOffset.x : rightOffset.x;
        const oy = linked ? linkedOffset.y : side === "left" ? leftOffset.y : rightOffset.y;
        touchRef.current = { sx: e.touches[0].clientX, sy: e.touches[0].clientY, ox, oy, side: linked ? "left" : side };
        pinchRef.current = null;
      }
    }
  }, [zoomable, linked, linkedScale, leftScale, rightScale, linkedOffset, leftOffset, rightOffset, sideAt]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (!zoomable) return;
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const next = clamp(pinchRef.current.startScale * (Math.hypot(dx, dy) / pinchRef.current.dist));
      const { side } = pinchRef.current;
      if (side === "linked") setLinkedScale(next);
      else if (side === "left") setLeftScale(next);
      else setRightScale(next);
    } else if (e.touches.length === 1 && touchRef.current) {
      const nx = touchRef.current.ox + e.touches[0].clientX - touchRef.current.sx;
      const ny = touchRef.current.oy + e.touches[0].clientY - touchRef.current.sy;
      if (linked) setLinkedOffset({ x: nx, y: ny });
      else if (touchRef.current.side === "left") setLeftOffset({ x: nx, y: ny });
      else setRightOffset({ x: nx, y: ny });
    }
  }, [zoomable]);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null;
    touchRef.current = null;
  }, []);

  const anyZoomed = linked ? linkedScale > 1 : leftScale > 1 || rightScale > 1;

  const cursorCls = isSliderDragging
    ? "cursor-ew-resize"
    : isDragging
      ? "cursor-grabbing"
      : zoomable && anyZoomed
        ? "cursor-grab"
        : "";

  // Size the frame to the reference aspect: full height, width derived from the aspect and
  // centered. Driven by height (modal is always landscape) so it never overflows, and the
  // frame only changes when the reference (left) image changes — not the compared one.
  const viewportStyle: React.CSSProperties = fillContainer
    ? {
        touchAction: zoomable && anyZoomed ? "none" : "pan-y",
        maxHeight: "100%",
        maxWidth: "100%",
        ...(containerAspect
          ? { height: "100%", width: "auto", aspectRatio: containerAspect }
          : { height: "100%", width: "100%" }),
      }
    : {
        touchAction: zoomable && anyZoomed ? "none" : "pan-y",
        maxHeight,
        width: "100%",
        maxWidth: "min(1600px, 96vw)",
        margin: "0 auto",
        ...(containerAspect ? { aspectRatio: containerAspect } : { minHeight: "12rem" }),
      };

  const canUseSlider = leftReady || rightReady;

  const zoomBarCls = "flex items-center gap-0.5 rounded-full bg-black/55 p-0.5 text-white backdrop-blur-sm";

  return (
    <div className={`relative flex h-full min-h-0 w-full items-center justify-center ${className}`}>
      <div
        ref={viewportRef}
        className={`relative h-full w-full max-h-full select-none overflow-hidden rounded-xl bg-neutral-950 ${cursorCls} ${fillContainer ? "max-w-full" : ""}`}
        style={viewportStyle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="relative h-full w-full">
          {right.signedUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={right.signedUrl}
              alt={rightLabel}
              decoding="async"
              loading="eager"
              fetchPriority="high"
              className={`transition-opacity duration-100 ${rightReady ? "opacity-100" : "opacity-0"}`}
              style={{ ...imgStyle, ...(linked ? linkedLayerTransform : layerTransform(rightScale, rightOffset)) }}
              draggable={false}
              onLoad={onRightLoad}
            />
          )}
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          >
            {left.signedUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={left.signedUrl}
                alt={leftLabel}
                decoding="async"
                loading="eager"
                fetchPriority="high"
                className={`transition-opacity duration-100 ${leftReady ? "opacity-100" : "opacity-0"}`}
                style={{ ...imgStyle, ...(linked ? linkedLayerTransform : layerTransform(leftScale, leftOffset)) }}
                draggable={false}
                onLoad={onLeftLoad}
              />
            )}
          </div>

          <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white backdrop-blur-sm">
            {leftLabel}
          </span>
          <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white backdrop-blur-sm">
            {rightLabel}
          </span>

          {interactive && canUseSlider && (
            <>
              <div
                className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]"
                style={{ left: `${position}%` }}
              />
              <div
                role="slider"
                aria-valuenow={position}
                aria-label="Compare split position"
                onPointerDown={onSliderPointerDown}
                onPointerMove={onSliderPointerMove}
                onPointerUp={onSliderPointerUp}
                className="absolute top-1/2 z-30 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-neutral-950 text-sm text-white shadow-lg touch-none"
                style={{ left: `${position}%` }}
              >
                ⇄
              </div>
            </>
          )}
        </div>

        {/* Per-side loaders — slider usable as soon as one image is ready */}
        {!leftReady && (
          <div className="pointer-events-none absolute left-3 bottom-3 z-40 rounded bg-black/60 px-2 py-1 text-[10px] text-white/70">
            Loading left…
          </div>
        )}
        {!rightReady && (
          <div className="pointer-events-none absolute right-3 bottom-3 z-40 rounded bg-black/60 px-2 py-1 text-[10px] text-white/70">
            Loading right…
          </div>
        )}

        {zoomable && linked && (leftReady || rightReady) && (
          <div className={`absolute right-2 top-2 z-50 ${zoomBarCls}`}>
            <button type="button" aria-label="Zoom out" onClick={() => setLinkedScale((s) => clamp(s - ZOOM_STEP))} disabled={linkedScale <= MIN_SCALE} className="flex h-8 w-8 items-center justify-center rounded-full text-base hover:bg-white/15 disabled:opacity-30">−</button>
            <span className="w-9 text-center text-[11px] tabular-nums">{Math.round(linkedScale * 100)}%</span>
            <button type="button" aria-label="Zoom in" onClick={() => setLinkedScale((s) => clamp(s + ZOOM_STEP))} disabled={linkedScale >= MAX_SCALE} className="flex h-8 w-8 items-center justify-center rounded-full text-base hover:bg-white/15 disabled:opacity-30">+</button>
            {linkedScale > 1 && <button type="button" onClick={resetLinked} className="ml-0.5 rounded-full px-2 text-[11px] hover:bg-white/15">Fit</button>}
          </div>
        )}

        {zoomable && !linked && (leftReady || rightReady) && (
          <>
            <div className={`absolute left-2 top-2 z-50 ${zoomBarCls}`}>
              <span className="pl-1 text-[9px] font-semibold text-white/50">L</span>
              <button type="button" aria-label="Zoom out left" onClick={() => setLeftScale((s) => clamp(s - ZOOM_STEP))} disabled={leftScale <= MIN_SCALE} className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30">−</button>
              <span className="w-8 text-center text-[10px] tabular-nums">{Math.round(leftScale * 100)}%</span>
              <button type="button" aria-label="Zoom in left" onClick={() => setLeftScale((s) => clamp(s + ZOOM_STEP))} disabled={leftScale >= MAX_SCALE} className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30">+</button>
              {leftScale > 1 && <button type="button" onClick={resetLeft} className="rounded-full px-1.5 text-[9px] hover:bg-white/15">Fit</button>}
            </div>
            <div className={`absolute right-2 top-2 z-50 ${zoomBarCls}`}>
              <span className="pl-1 text-[9px] font-semibold text-white/50">R</span>
              <button type="button" aria-label="Zoom out right" onClick={() => setRightScale((s) => clamp(s - ZOOM_STEP))} disabled={rightScale <= MIN_SCALE} className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30">−</button>
              <span className="w-8 text-center text-[10px] tabular-nums">{Math.round(rightScale * 100)}%</span>
              <button type="button" aria-label="Zoom in right" onClick={() => setRightScale((s) => clamp(s + ZOOM_STEP))} disabled={rightScale >= MAX_SCALE} className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30">+</button>
              {rightScale > 1 && <button type="button" onClick={resetRight} className="rounded-full px-1.5 text-[9px] hover:bg-white/15">Fit</button>}
            </div>
          </>
        )}

        {zoomable && !anyZoomed && (leftReady || rightReady) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex justify-center" aria-hidden>
            <span className="rounded-full bg-black/40 px-2.5 py-0.5 text-[10px] text-white/65 backdrop-blur-sm">
              {linked
                ? "scroll or double-click to zoom · drag ⇄ to compare"
                : "scroll on left/right half to zoom each side · drag ⇄ to compare"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export { aspectsDiffer, sizeFor };
