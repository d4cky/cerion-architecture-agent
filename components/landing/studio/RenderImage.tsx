"use client";

import { useEffect, useRef, useState } from "react";
import { imageFor } from "@/lib/landing/session";

/**
 * A real render from the replayed session, as <picture> (AVIF → WebP). With `reveal` < 1 a canvas
 * shows it at a coarse pixel size that sharpens in discrete passes as `reveal` rises — the
 * "rendering" moment, driven by scroll instead of time. Only redraws when the pass changes.
 */
const PASSES = [72, 48, 32, 22, 14, 9, 6, 4, 2];

export function RenderImage({
  id,
  alt,
  reveal = 1,
  className = "",
  thumb = false,
  priority = false,
  lazy = false,
}: {
  id: string;
  alt: string;
  reveal?: number;
  className?: string;
  thumb?: boolean;
  priority?: boolean;
  /** Native lazy loading (for images far down the page). */
  lazy?: boolean;
}) {
  const src = imageFor({ id });
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const revealing = reveal < 0.999;
  const pass = revealing ? PASSES[Math.min(PASSES.length - 1, Math.floor(reveal * PASSES.length))] : 1;

  useEffect(() => {
    const img = imgRef.current;
    if (!img) return;
    if (img.complete && img.naturalWidth > 0) setReady(true);
  }, [id]);

  useEffect(() => {
    if (!revealing || !ready) return;
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!img || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 450;
    canvas.width = w;
    canvas.height = h;
    const bw = Math.max(1, Math.round(w / pass));
    const bh = Math.max(1, Math.round(h / pass));
    const small = document.createElement("canvas");
    small.width = bw;
    small.height = bh;
    const sctx = small.getContext("2d");
    if (!sctx) return;
    // object-fit: cover crop, so the canvas lines up with the <img> underneath.
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = w / scale;
    const sh = h / scale;
    sctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, bw, bh);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(small, 0, 0, bw, bh, 0, 0, w, h);
  }, [pass, revealing, ready]);

  // The wrapper must be positioned for the absolutely placed picture/canvas inside it. Callers that
  // place it absolutely pass `absolute`; adding `relative` too would override that (Tailwind emits
  // .relative after .absolute) and collapse the wrapper to zero height.
  const position = /\babsolute\b/.test(className) ? "" : "relative ";
  return (
    <div className={`${position}overflow-hidden bg-neutral-200 ${className}`}>
      {failed ? (
        <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 text-xs text-neutral-400">{alt}</div>
      ) : (
        <picture>
          {!thumb && src.avif && <source srcSet={src.avif} type="image/avif" />}
          <img
            ref={imgRef}
            src={thumb ? src.thumb : src.full}
            alt={alt}
            decoding="async"
            loading={lazy && !priority ? "lazy" : "eager"}
            fetchPriority={priority ? "high" : undefined}
            onLoad={() => setReady(true)}
            onError={() => setFailed(true)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${revealing ? "opacity-0" : "opacity-100"}`}
          />
        </picture>
      )}
      {revealing && !failed && <canvas ref={canvasRef} aria-hidden className="absolute inset-0 h-full w-full" />}
    </div>
  );
}
