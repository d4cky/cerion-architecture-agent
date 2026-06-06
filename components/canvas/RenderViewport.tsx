"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import type { LoopStatus } from "@/hooks/useGenerateLoop";

const MIN_SCALE = 1;
const MAX_SCALE = 3;
const STEP = 0.25;

function shortModelName(id: string | null | undefined): string {
  if (!id) return "";
  if (id.includes("seedream")) return "Seedream 4.5";
  if (id.includes("nano-banana-pro")) return "Nano Banana Pro";
  return id.split("/").pop() ?? id;
}

// Small status pill colors keyed off the version status.
function statusStyle(status: RenderVersion["status"]): string {
  switch (status) {
    case "approved":
      return "bg-emerald-100 text-emerald-700";
    case "failed":
      return "bg-red-100 text-red-700";
    case "generating":
      return "bg-blue-100 text-blue-700";
    default:
      return "bg-neutral-100 text-neutral-600";
  }
}

// Main render preview — pinch/zoom on touch, +/- zoom on desktop, metadata strip below.
export function RenderViewport({
  current,
  status,
  onImageError,
}: {
  current?: RenderVersion;
  status: LoopStatus;
  onImageError?: () => void;
}) {
  const isGenerating = status === "generating";
  const hasImage = !!current?.signedUrl;
  const [scale, setScale] = useState(1);
  // Shimmer during version switch (normal loading transition).
  const [imgLoading, setImgLoading] = useState(false);
  // True after onError fires; suppresses the native broken-image icon and shows "Refreshing…".
  const [imgLoadError, setImgLoadError] = useState(false);
  const pinchRef = useRef<{ dist: number; startScale: number } | null>(null);
  // Guard so we only call onImageError once per URL — prevents re-sign loops.
  const hasTriedRefresh = useRef(false);
  // Skip the loading shimmer on the very first render (image already present from initial load).
  const isFirstVersionRender = useRef(true);

  const clamp = (n: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, n));

  // When the selected version (or its URL after a re-sign) changes, enter loading state.
  useEffect(() => {
    if (!current?.signedUrl) return;
    if (isFirstVersionRender.current) {
      isFirstVersionRender.current = false;
      return;
    }
    setImgLoading(true);
    setImgLoadError(false);
    hasTriedRefresh.current = false;
  }, [current?.id, current?.signedUrl]);

  const handleImgLoad = useCallback(() => setImgLoading(false), []);

  const handleImgError = useCallback(() => {
    setImgLoading(false);
    setImgLoadError(true);
    // Re-sign once: ask the parent to invalidate the project query so all signedUrls
    // are refreshed. The useEffect above picks up the new signedUrl and resets the error.
    if (!hasTriedRefresh.current) {
      hasTriedRefresh.current = true;
      onImageError?.();
    }
  }, [onImageError]);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { dist: Math.hypot(dx, dy), startScale: scale };
    }
  }, [scale]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 2 || !pinchRef.current) return;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    const ratio = dist / pinchRef.current.dist;
    setScale(clamp(pinchRef.current.startScale * ratio));
  }, []);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null;
    if (scale < 1.05) setScale(1);
  }, [scale]);

  // Metadata read straight off the current version (no extra fetch).
  const displayModel = shortModelName(current?.model_used);
  const score = current?.qc_score;

  // Shimmer overlay is shown for: generation in progress, normal loading transition, or error recovery.
  const showOverlay = isGenerating || imgLoading || imgLoadError;
  // Label only for states where the user needs feedback — not for silent loading transitions.
  const overlayLabel = isGenerating
    ? { text: "Generating your revision…", sub: "~10–15s" }
    : imgLoadError
    ? { text: "Refreshing image…", sub: null }
    : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 shadow-sm">
        {hasImage ? (
          <div
            className="flex h-full w-full items-center justify-center overflow-hidden"
            style={{ touchAction: "pan-y pinch-zoom" }}
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.signedUrl}
              alt="current render"
              className={`max-h-full max-w-full object-contain transition-opacity duration-200 ${
                imgLoadError ? "opacity-0" : isGenerating ? "opacity-75" : "opacity-100"
              }`}
              style={{ transform: `scale(${scale})`, transformOrigin: "center center" }}
              draggable={false}
              onLoad={handleImgLoad}
              onError={handleImgError}
            />
          </div>
        ) : (
          <div className="flex max-w-xs flex-col items-center gap-2 px-6 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-neutral-200/80 text-lg text-neutral-400">
              ◻
            </div>
            <p className="text-sm font-medium text-neutral-600">No render yet</p>
            <p className="text-xs leading-relaxed text-neutral-500">
              Describe a change below and hit Generate — your first version will appear here.
            </p>
          </div>
        )}

        {showOverlay && (
          <div className="pointer-events-none absolute inset-0 rounded-xl" aria-hidden>
            <div className="absolute inset-0 bg-white/25" />
            <div className="absolute inset-0 animate-shimmer bg-gradient-to-r from-transparent via-white/50 to-transparent bg-[length:200%_100%]" />
            {overlayLabel && (
              <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-white/80 to-transparent pb-4 pt-10">
                <p className="text-sm font-medium text-neutral-700">
                  {overlayLabel.text}
                  {overlayLabel.sub && (
                    <span className="font-normal text-neutral-500"> {overlayLabel.sub}</span>
                  )}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Zoom controls (work with mouse + touch) */}
        {hasImage && !isGenerating && !imgLoadError && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black/55 p-1 text-white backdrop-blur-sm">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => setScale((s) => clamp(s - STEP))}
              disabled={scale <= MIN_SCALE}
              className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none transition-colors hover:bg-white/15 disabled:opacity-30"
            >
              −
            </button>
            <span className="w-9 text-center text-[11px] tabular-nums">{Math.round(scale * 100)}%</span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => setScale((s) => clamp(s + STEP))}
              disabled={scale >= MAX_SCALE}
              className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none transition-colors hover:bg-white/15 disabled:opacity-30"
            >
              +
            </button>
            {scale > 1 && (
              <button
                type="button"
                onClick={() => setScale(1)}
                className="ml-0.5 rounded-full px-2 text-[11px] transition-colors hover:bg-white/15"
              >
                Fit
              </button>
            )}
            <a
              href={current.signedUrl}
              download
              className="ml-0.5 rounded-full px-2 py-1.5 text-[11px] transition-colors hover:bg-white/15"
            >
              Download
            </a>
          </div>
        )}
      </div>

      {/* Metadata strip — only shown when a real version is loaded */}
      {hasImage && current && (
        <div className="flex flex-wrap items-center gap-2 px-0.5 text-[11px] text-neutral-500">
          <span className={`rounded-full px-2 py-0.5 font-medium capitalize ${statusStyle(current.status)}`}>
            {current.status}
          </span>
          {current.source === "compare" && (
            <span className={`rounded-full px-2 py-0.5 font-medium ${current.is_winner ? "bg-cyan-100 text-cyan-700" : "bg-neutral-100 text-neutral-500"}`}>
              ⇄ compare{current.is_winner ? " · winner" : ""}
            </span>
          )}
          {current.source === "board" && (
            <span className="rounded-full bg-violet-100 px-2 py-0.5 font-medium text-violet-700">
              ⊞ board
            </span>
          )}
          {displayModel && (
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-600">{displayModel}</span>
          )}
          <span className="rounded-full bg-neutral-100 px-2 py-0.5 capitalize text-neutral-600">
            {current.resolution}
          </span>
          {typeof score === "number" && (
            <span className="ml-auto flex items-center gap-1 font-medium text-neutral-600">
              QC
              <span className={score >= 0.75 ? "text-emerald-600" : score > 0 ? "text-amber-600" : "text-neutral-400"}>{score.toFixed(2)}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
