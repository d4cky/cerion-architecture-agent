"use client";
/* eslint-disable react-hooks/set-state-in-effect -- intentional sync-from-prop / image-ready / reset effects */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import { CompareZoomPanel, cacheImageSize, sizeFor, type PanelView } from "@/components/canvas/CompareZoomPanel";

export type CompareFitMode = "contain" | "side-by-side";
export type CompareZoomMode = "independent" | "linked";

type ImgSize = { w: number; h: number };

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const ZOOM_STEP = 0.25;
const ASPECT_MISMATCH_THRESHOLD = 0.025;

function aspectsDiffer(a: ImgSize, b: ImgSize): boolean {
  const r1 = a.w / a.h;
  const r2 = b.w / b.h;
  return Math.abs(r1 - r2) / Math.max(r1, r2) > ASPECT_MISMATCH_THRESHOLD;
}

function probeCached(url: string): ImgSize | null {
  const img = new Image();
  img.src = url;
  if (img.complete && img.naturalWidth > 0) return { w: img.naturalWidth, h: img.naturalHeight };
  return null;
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
 * Slider toggle would read a stale "ratios match" before they're measured.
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
  maxHeight = "100%",
  fillContainer = false,
  className = "",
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
  zoomable?: boolean;
}) {
  const [linkedView, setLinkedView] = useState<PanelView>({ scale: 1, offset: { x: 0, y: 0 } });
  useEffect(() => {
    setLinkedView({ scale: 1, offset: { x: 0, y: 0 } });
  }, [left.id, right.id, zoomMode]);

  if (fitMode === "side-by-side") {
    const linked = zoomMode === "linked";
    return (
      <div className={`grid h-full min-h-0 w-full grid-cols-1 gap-3 sm:grid-cols-2 ${className}`}>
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
      zoomMode={zoomMode}
      fillContainer={fillContainer}
      className={className}
      zoomable={zoomable}
    />
  );
}

type Vec = { x: number; y: number };

function ZoomBar({
  label,
  scale,
  onZoom,
  onReset,
  className,
}: {
  label?: string;
  scale: number;
  onZoom: (delta: number) => void;
  onReset: () => void;
  className: string;
}) {
  return (
    <div className={`absolute z-50 flex items-center gap-0.5 rounded-full bg-black/55 p-0.5 text-white backdrop-blur-sm ${className}`}>
      {label && <span className="pl-1 text-[9px] font-semibold text-white/50">{label}</span>}
      <button type="button" aria-label={`Zoom out ${label ?? ""}`} onClick={() => onZoom(-ZOOM_STEP)} disabled={scale <= MIN_SCALE} className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30">−</button>
      <span className="w-8 text-center text-[10px] tabular-nums">{Math.round(scale * 100)}%</span>
      <button type="button" aria-label={`Zoom in ${label ?? ""}`} onClick={() => onZoom(ZOOM_STEP)} disabled={scale >= MAX_SCALE} className="flex h-7 w-7 items-center justify-center rounded-full text-sm hover:bg-white/15 disabled:opacity-30">+</button>
      {scale > 1 && <button type="button" onClick={onReset} className="rounded-full px-1.5 text-[10px] hover:bg-white/15">Fit</button>}
    </div>
  );
}

// Slider overlay mode — used only when aspect ratios match, so both images fill the same
// frame and the wipe is a true 1:1 comparison.
function SliderCompare({
  left,
  right,
  leftLabel,
  rightLabel,
  position,
  onPositionChange,
  zoomMode,
  fillContainer,
  className,
  zoomable,
}: {
  left: RenderVersion;
  right: RenderVersion;
  leftLabel: string;
  rightLabel: string;
  position: number;
  onPositionChange: (n: number) => void;
  zoomMode: CompareZoomMode;
  fillContainer: boolean;
  className: string;
  zoomable: boolean;
}) {
  const linked = zoomMode === "linked";

  const [leftReady, setLeftReady] = useState(() => !!(left.signedUrl && probeCached(left.signedUrl)));
  const [rightReady, setRightReady] = useState(() => !!(right.signedUrl && probeCached(right.signedUrl)));

  // Per-side zoom for independent mode; a single shared transform for linked mode.
  const [linkedScale, setLinkedScale] = useState(1);
  const [linkedOffset, setLinkedOffset] = useState<Vec>({ x: 0, y: 0 });
  const [leftScale, setLeftScale] = useState(1);
  const [leftOffset, setLeftOffset] = useState<Vec>({ x: 0, y: 0 });
  const [rightScale, setRightScale] = useState(1);
  const [rightOffset, setRightOffset] = useState<Vec>({ x: 0, y: 0 });

  const [isSliderDragging, setIsSliderDragging] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const linkedOffsetRef = useRef<Vec>({ x: 0, y: 0 });
  const leftOffsetRef = useRef<Vec>({ x: 0, y: 0 });
  const rightOffsetRef = useRef<Vec>({ x: 0, y: 0 });
  const dragRef = useRef<{ side: "left" | "right" | "linked"; sx: number; sy: number; ox: number; oy: number } | null>(null);
  const sliderRef = useRef<{ startX: number; startPos: number; rectW: number } | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);

  const clamp = (n: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

  useLayoutEffect(() => { linkedOffsetRef.current = linkedOffset; }, [linkedOffset]);
  useLayoutEffect(() => { leftOffsetRef.current = leftOffset; }, [leftOffset]);
  useLayoutEffect(() => { rightOffsetRef.current = rightOffset; }, [rightOffset]);

  const reset = useCallback(() => {
    setLinkedScale(1); setLinkedOffset({ x: 0, y: 0 });
    setLeftScale(1); setLeftOffset({ x: 0, y: 0 });
    setRightScale(1); setRightOffset({ x: 0, y: 0 });
  }, []);
  useEffect(() => { reset(); }, [left.id, right.id, zoomMode, reset]);

  useLayoutEffect(() => {
    const url = left.signedUrl ?? "";
    const cached = url ? probeCached(url) : null;
    if (cached) { cacheImageSize(left.id, cached.w, cached.h); setLeftReady(true); } else setLeftReady(false);
  }, [left.id, left.signedUrl]);

  useLayoutEffect(() => {
    const url = right.signedUrl ?? "";
    const cached = url ? probeCached(url) : null;
    if (cached) { cacheImageSize(right.id, cached.w, cached.h); setRightReady(true); } else setRightReady(false);
  }, [right.id, right.signedUrl]);

  const onLeftLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    cacheImageSize(left.id, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
    setLeftReady(true);
  }, [left.id]);
  const onRightLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    cacheImageSize(right.id, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
    setRightReady(true);
  }, [right.id]);

  // Which half of the split the pointer is over — drives independent zoom/pan.
  const sideAt = (clientX: number): "left" | "right" => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return "left";
    return ((clientX - rect.left) / rect.width) * 100 < position ? "left" : "right";
  };
  const settersFor = (side: "left" | "right" | "linked") =>
    side === "linked"
      ? { setScale: setLinkedScale, setOffset: setLinkedOffset, ref: linkedOffsetRef }
      : side === "left"
        ? { setScale: setLeftScale, setOffset: setLeftOffset, ref: leftOffsetRef }
        : { setScale: setRightScale, setOffset: setRightOffset, ref: rightOffsetRef };
  const scaleFor = (side: "left" | "right" | "linked") =>
    side === "linked" ? linkedScale : side === "left" ? leftScale : rightScale;

  const applyZoom = (side: "left" | "right" | "linked", factor: number, cx: number, cy: number) => {
    const { setScale, setOffset } = settersFor(side);
    setScale((s) => {
      const next = clamp(s * factor);
      const ratio = next / s;
      setOffset((prev) => ({ x: prev.x * ratio + cx * (1 - ratio), y: prev.y * ratio + cy * (1 - ratio) }));
      return next;
    });
  };

  // +/- button zoom: additive step around center, resetting pan once back to fit.
  const stepZoom = (side: "left" | "right" | "linked", delta: number) => {
    const { setScale, setOffset } = settersFor(side);
    setScale((s) => {
      const next = clamp(s + delta);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const transformFor = (scale: number, offset: Vec): React.CSSProperties | undefined =>
    zoomable ? { transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, transformOrigin: "center center" } : undefined;
  const leftTransform = linked ? transformFor(linkedScale, linkedOffset) : transformFor(leftScale, leftOffset);
  const rightTransform = linked ? transformFor(linkedScale, linkedOffset) : transformFor(rightScale, rightOffset);

  const onWheel = (e: React.WheelEvent) => {
    if (!zoomable) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = e.clientX - rect.left - rect.width / 2;
    const cy = e.clientY - rect.top - rect.height / 2;
    applyZoom(linked ? "linked" : sideAt(e.clientX), factor, cx, cy);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!zoomable || e.pointerType !== "mouse" || isSliderDragging) return;
    const side = linked ? "linked" : sideAt(e.clientX);
    if (scaleFor(side) <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const { ref } = settersFor(side);
    dragRef.current = { side, sx: e.clientX, sy: e.clientY, ox: ref.current.x, oy: ref.current.y };
    setIsPanning(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const d = dragRef.current;
    settersFor(d.side).setOffset({ x: d.ox + e.clientX - d.sx, y: d.oy + e.clientY - d.sy });
  };

  const onPointerUp = () => { dragRef.current = null; setIsPanning(false); };

  const onDoubleClick = (e: React.MouseEvent) => {
    if (!zoomable) return;
    const side = linked ? "linked" : sideAt(e.clientX);
    const { setScale, setOffset } = settersFor(side);
    if (scaleFor(side) > 1) { setScale(1); setOffset({ x: 0, y: 0 }); } else setScale(2);
  };

  const onSliderPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sliderRef.current = { startX: e.clientX, startPos: position, rectW: rect.width };
    setIsSliderDragging(true);
  };

  const onSliderPointerMove = (e: React.PointerEvent) => {
    if (!sliderRef.current) return;
    const delta = ((e.clientX - sliderRef.current.startX) / sliderRef.current.rectW) * 100;
    onPositionChange(Math.min(100, Math.max(0, sliderRef.current.startPos + delta)));
  };

  const onSliderPointerUp = () => { sliderRef.current = null; setIsSliderDragging(false); };

  const anyZoomed = linked ? linkedScale > 1 : leftScale > 1 || rightScale > 1;
  const cursorCls = isSliderDragging ? "cursor-ew-resize" : isPanning ? "cursor-grabbing" : zoomable && anyZoomed ? "cursor-grab" : "";
  const canUseSlider = leftReady || rightReady;

  const imgStyle: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain" };

  return (
    <div className={`relative flex h-full min-h-0 w-full items-center justify-center ${className}`}>
      <div
        ref={viewportRef}
        className={`relative h-full w-full max-h-full select-none overflow-hidden rounded-xl bg-neutral-950 ${cursorCls} ${fillContainer ? "max-w-full" : ""}`}
        style={{ touchAction: zoomable && anyZoomed ? "none" : "pan-y", width: "100%", height: "100%", maxHeight: "100%", maxWidth: "100%" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        onDoubleClick={onDoubleClick}
      >
        <div className="relative h-full w-full">
          {right.signedUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={right.signedUrl}
              alt={rightLabel}
              decoding="async"
              className={`transition-opacity duration-100 ${rightReady ? "opacity-100" : "opacity-0"}`}
              style={{ ...imgStyle, ...rightTransform }}
              draggable={false}
              onLoad={onRightLoad}
            />
          )}
          <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}>
            {left.signedUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={left.signedUrl}
                alt={leftLabel}
                decoding="async"
                className={`transition-opacity duration-100 ${leftReady ? "opacity-100" : "opacity-0"}`}
                style={{ ...imgStyle, ...leftTransform }}
                draggable={false}
                onLoad={onLeftLoad}
              />
            )}
          </div>

          <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white backdrop-blur-sm">{leftLabel}</span>
          <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white backdrop-blur-sm">{rightLabel}</span>

          {canUseSlider && (
            <>
              <div className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.45)]" style={{ left: `${position}%` }} />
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

        {!leftReady && <div className="pointer-events-none absolute left-3 bottom-3 z-40 rounded bg-black/60 px-2 py-1 text-[10px] text-white/70">Loading left…</div>}
        {!rightReady && <div className="pointer-events-none absolute right-3 bottom-3 z-40 rounded bg-black/60 px-2 py-1 text-[10px] text-white/70">Loading right…</div>}

        {zoomable && (leftReady || rightReady) && (
          linked ? (
            <ZoomBar
              className="right-2 top-2"
              scale={linkedScale}
              onZoom={(d) => stepZoom("linked", d)}
              onReset={() => { setLinkedScale(1); setLinkedOffset({ x: 0, y: 0 }); }}
            />
          ) : (
            <>
              <ZoomBar
                label="L"
                className="left-2 bottom-2"
                scale={leftScale}
                onZoom={(d) => stepZoom("left", d)}
                onReset={() => { setLeftScale(1); setLeftOffset({ x: 0, y: 0 }); }}
              />
              <ZoomBar
                label="R"
                className="right-2 bottom-2"
                scale={rightScale}
                onZoom={(d) => stepZoom("right", d)}
                onReset={() => { setRightScale(1); setRightOffset({ x: 0, y: 0 }); }}
              />
            </>
          )
        )}

        {zoomable && !anyZoomed && (leftReady || rightReady) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 z-10 flex justify-center" aria-hidden>
            <span className="rounded-full bg-black/40 px-2.5 py-0.5 text-[10px] text-white/65 backdrop-blur-sm">
              {linked ? "scroll or double-click to zoom · drag ⇄ to compare" : "scroll on a side to zoom it independently · drag ⇄ to compare"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export { aspectsDiffer, sizeFor };
