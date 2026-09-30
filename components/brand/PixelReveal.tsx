"use client";

import { useEffect, useRef, useState } from "react";

/**
 * An image that resolves the way a render does: from coarse tiles to full resolution, in
 * discrete passes (48px → 32 → 16 → … → 1). The real <img> is always in the DOM (SEO, LCP, no-JS);
 * a canvas draws the passes on top and fades away once the image is sharp. Reduced motion, or a
 * failed canvas, simply shows the image.
 */
const PASSES = [64, 40, 24, 16, 10, 6, 4, 2];

export function PixelReveal({
  src,
  alt,
  className = "",
  imgClassName = "",
  passMs = 95,
  delayMs = 0,
  /** Start as soon as mounted (default) or when scrolled into view. */
  trigger = "mount",
  priority = false,
  sizes,
  onDone,
}: {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  passMs?: number;
  delayMs?: number;
  trigger?: "mount" | "visible";
  priority?: boolean;
  sizes?: string;
  onDone?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<"idle" | "running" | "done">("idle");
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const img = imgRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !img || !canvas) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reduced motion: skip straight to the sharp image
      setPhase("done");
      onDoneRef.current?.();
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const run = async () => {
      try {
        if (!img.complete || img.naturalWidth === 0) await img.decode();
      } catch {
        // Broken image: nothing to reconstruct — let the <img> (and its alt) stand.
        setPhase("done");
        return;
      }
      if (cancelled) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setPhase("done");
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.round(wrap.clientWidth * dpr));
      const h = Math.max(1, Math.round(wrap.clientHeight * dpr));
      canvas.width = w;
      canvas.height = h;

      // object-fit: cover source rect, so the canvas lines up with the <img> exactly.
      const iw = img.naturalWidth;
      const ih = img.naturalHeight;
      const scale = Math.max(w / iw, h / ih);
      const sw = w / scale;
      const sh = h / scale;
      const sx = (iw - sw) / 2;
      const sy = (ih - sh) / 2;

      const small = document.createElement("canvas");
      const sctx = small.getContext("2d");
      if (!sctx) {
        setPhase("done");
        return;
      }

      const drawPass = (block: number) => {
        const bw = Math.max(1, Math.round(w / (block * dpr)));
        const bh = Math.max(1, Math.round(h / (block * dpr)));
        small.width = bw;
        small.height = bh;
        sctx.imageSmoothingEnabled = true;
        sctx.drawImage(img, sx, sy, sw, sh, 0, 0, bw, bh);
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(small, 0, 0, bw, bh, 0, 0, w, h);
      };

      setPhase("running");
      drawPass(PASSES[0]);
      PASSES.forEach((block, i) => {
        timers.push(window.setTimeout(() => !cancelled && drawPass(block), delayMs + i * passMs));
      });
      timers.push(
        window.setTimeout(() => {
          if (cancelled) return;
          setPhase("done");
          onDoneRef.current?.();
        }, delayMs + PASSES.length * passMs),
      );
    };

    if (trigger === "visible" && "IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            void run();
          }
        },
        { rootMargin: "0px 0px -15% 0px" },
      );
      io.observe(wrap);
      return () => {
        cancelled = true;
        io.disconnect();
        timers.forEach(clearTimeout);
      };
    }
    void run();
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [src, passMs, delayMs, trigger]);

  return (
    <div ref={wrapRef} className={`relative overflow-hidden ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static, pre-compressed asset; the canvas needs the same element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        sizes={sizes}
        decoding="async"
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        className={`absolute inset-0 h-full w-full object-cover ${imgClassName}`}
      />
      <canvas
        ref={canvasRef}
        aria-hidden
        // Before the first pass is drawn, `pixel-reveal-cover` hides the sharp image — but only
        // under the `js` class the head script sets, so with no JavaScript the image just shows.
        className={`pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-500 ease-out-expo ${
          phase === "running" ? "opacity-100" : "opacity-0"
        } ${phase === "idle" && trigger === "mount" ? "pixel-reveal-cover" : ""}`}
      />
    </div>
  );
}
