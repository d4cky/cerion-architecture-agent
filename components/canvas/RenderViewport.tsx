"use client";

import { useCallback, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import type { LoopStatus } from "@/hooks/useGenerateLoop";

// Main render preview — pinch/zoom on touch, shimmer while generating.
export function RenderViewport({
  current,
  status,
}: {
  current?: RenderVersion;
  status: LoopStatus;
}) {
  const isGenerating = status === "generating";
  const hasImage = !!current?.signedUrl;
  const [scale, setScale] = useState(1);
  const pinchRef = useRef<{ dist: number; startScale: number } | null>(null);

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
    setScale(Math.min(3, Math.max(1, pinchRef.current.startScale * ratio)));
  }, []);

  const onTouchEnd = useCallback(() => {
    pinchRef.current = null;
    if (scale < 1.05) setScale(1);
  }, [scale]);

  return (
    <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100 shadow-sm">
      {hasImage ? (
        <div
          className="flex h-full w-full items-center justify-center overflow-hidden touch-pan-y"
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
              isGenerating ? "opacity-75" : "opacity-100"
            }`}
            style={{ transform: `scale(${scale})`, transformOrigin: "center center" }}
            draggable={false}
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

      {isGenerating && (
        <div className="pointer-events-none absolute inset-0 rounded-xl" aria-hidden>
          <div className="absolute inset-0 bg-white/25" />
          <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent bg-[length:200%_100%] animate-shimmer" />
          <div className="absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-white/80 to-transparent pb-4 pt-10">
            <p className="text-sm font-medium text-neutral-700">
              Generating your revision…
              <span className="font-normal text-neutral-500"> ~10–15s</span>
            </p>
          </div>
        </div>
      )}

      {hasImage && scale > 1 && (
        <button
          type="button"
          onClick={() => setScale(1)}
          className="absolute right-2 top-2 min-h-[44px] min-w-[44px] rounded-full bg-black/50 px-2 text-xs text-white backdrop-blur-sm"
        >
          Fit
        </button>
      )}
    </div>
  );
}
