"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ZoomIn, ZoomOut, X, ChevronLeft, ChevronRight, Download } from "lucide-react";

export interface LightboxImage {
  url: string;
  title?: string;
  subtitle?: string;
  filename?: string;
}

/** Force a download even for cross-origin (signed) URLs by fetching the blob first. */
export async function downloadImage(url: string, filename: string) {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
  } catch {
    window.open(url, "_blank");
  }
}

export default function ImageLightbox({
  images,
  index,
  onIndex,
  onClose,
  allowDownload = true,
}: {
  images: LightboxImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  allowDownload?: boolean;
}) {
  const img = images[index];
  const hasNav = images.length > 1;
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  // Per-URL load state so the viewer shows a spinner / error instead of a silent blank.
  const [loadState, setLoadState] = useState<Record<string, "ok" | "err">>({});
  const [attempts, setAttempts] = useState<Record<string, number>>({});
  const stageRef = useRef<HTMLDivElement>(null);

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const go = useCallback(
    (dir: -1 | 1) => {
      onIndex((index + dir + images.length) % images.length);
      reset();
    },
    [index, images.length, onIndex, reset],
  );

  const zoomBy = useCallback((d: number) => {
    setScale((s) => {
      const next = Math.min(5, Math.max(1, +(s + d).toFixed(2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && hasNav) go(-1);
      else if (e.key === "ArrowRight" && hasNav) go(1);
      else if (e.key === "+" || e.key === "=") zoomBy(0.5);
      else if (e.key === "-") zoomBy(-0.5);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, go, hasNav, zoomBy]);

  // Non-passive wheel listener so preventDefault actually works (React's onWheel is passive).
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 0.3 : -0.3);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomBy]);

  if (!img || typeof document === "undefined") return null;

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

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90 backdrop-blur-sm" role="dialog" aria-modal="true">
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-white">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{img.title ?? "Image"}</p>
          {img.subtitle && <p className="truncate text-xs text-white/50">{img.subtitle}</p>}
        </div>
        <div className="flex items-center gap-2 text-sm">
          {hasNav && <span className="hidden tabular-nums text-white/60 sm:inline">{index + 1} / {images.length}</span>}
          <button type="button" onClick={() => zoomBy(-0.5)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20" aria-label="Zoom out"><ZoomOut className="h-4 w-4" /></button>
          <span className="w-12 text-center tabular-nums text-white/70">{Math.round(scale * 100)}%</span>
          <button type="button" onClick={() => zoomBy(0.5)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20" aria-label="Zoom in"><ZoomIn className="h-4 w-4" /></button>
          {allowDownload && (
            <button type="button" onClick={() => downloadImage(img.url, img.filename ?? "render.png")} className="ml-1 flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/20"><Download className="h-3.5 w-3.5" /> Download</button>
          )}
          <button type="button" onClick={onClose} className="ml-1 flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div ref={stageRef} className="relative flex-1 overflow-hidden" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        {hasNav && (
          <>
            <button type="button" onClick={() => go(-1)} className="absolute left-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Previous"><ChevronLeft className="h-5 w-5" /></button>
            <button type="button" onClick={() => go(1)} className="absolute right-3 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Next"><ChevronRight className="h-5 w-5" /></button>
          </>
        )}
        <div className="flex h-full w-full items-center justify-center p-4 sm:p-10">
          {!loadState[img.url] && (
            <span className="absolute h-8 w-8 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Loading" />
          )}
          {loadState[img.url] === "err" ? (
            <div className="text-center text-sm text-white/70">
              <p>Couldn&apos;t load this image.</p>
              <div className="mt-2 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => { setLoadState((s) => { const n = { ...s }; delete n[img.url]; return n; }); setAttempts((a) => ({ ...a, [img.url]: (a[img.url] ?? 0) + 1 })); }}
                  className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/20"
                >
                  Retry
                </button>
                <a href={img.url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-white/10 px-3 py-2 text-xs font-medium hover:bg-white/20">Open in new tab</a>
              </div>
            </div>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              // Cache-busting attempt counter auto-retries a transient load failure before erroring.
              key={`${img.url}#${attempts[img.url] ?? 0}`}
              src={(attempts[img.url] ?? 0) > 0 ? `${img.url}${img.url.includes("?") ? "&" : "?"}r=${attempts[img.url]}` : img.url}
              alt={img.title ?? "Image"}
              draggable={false}
              onLoad={() => setLoadState((s) => ({ ...s, [img.url]: "ok" }))}
              onError={() => {
                const n = attempts[img.url] ?? 0;
                if (n < 2) setAttempts((a) => ({ ...a, [img.url]: n + 1 }));
                else setLoadState((s) => ({ ...s, [img.url]: "err" }));
              }}
              onPointerDown={startPan}
              onDoubleClick={() => (scale > 1 ? reset() : zoomBy(1))}
              style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`, cursor: scale > 1 ? "grab" : "zoom-in", opacity: loadState[img.url] === "ok" ? 1 : 0 }}
              className="max-h-full max-w-full select-none rounded-lg shadow-2xl transition-transform duration-100"
            />
          )}
        </div>
      </div>
      <p className="pb-3 text-center text-[11px] text-white/40">Scroll or +/− to zoom · double-click to toggle · drag to pan{hasNav ? " · ← → to browse" : ""}</p>
    </div>,
    document.body,
  );
}
