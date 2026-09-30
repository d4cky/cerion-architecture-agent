"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { MASK_EDIT, V1 } from "@/lib/landing/session";
import { prefersReducedMotion } from "@/components/landing/useSectionProgress";
import { revealAt } from "@/lib/landing/reveal";

/**
 * Paint over part of the image; only that part changes. The brush draws into a small mask canvas
 * that becomes a CSS mask over the revised version, so the painted region resolves in render passes
 * and everything outside it stays exactly as it was. Illustrated with the example project: v1 and a
 * masked edit of it that recladded the upper volume in charred timber.
 */
const MASK_W = 160;
const MASK_H = 90;
const BRUSH = 10; // mask pixels

export function MaskBrush() {
  const areaRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<[number, number] | null>(null);
  const frame = useRef(0);
  const [mask, setMask] = useState<string | null>(null);
  const [painted, setPainted] = useState(false);
  const [reveal, setReveal] = useState(1);
  const [phase, setPhase] = useState<"idle" | "painting" | "rendered">("idle");

  useEffect(() => {
    const c = document.createElement("canvas");
    c.width = MASK_W;
    c.height = MASK_H;
    maskRef.current = c;
  }, []);

  const publish = useCallback(() => {
    frame.current = 0;
    if (maskRef.current) setMask(maskRef.current.toDataURL());
  }, []);

  const stamp = (clientX: number, clientY: number) => {
    const area = areaRef.current;
    const ctx = maskRef.current?.getContext("2d");
    if (!area || !ctx) return;
    const r = area.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * MASK_W;
    const y = ((clientY - r.top) / r.height) * MASK_H;
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#fff";
    ctx.lineCap = "round";
    ctx.lineWidth = BRUSH * 2;
    ctx.beginPath();
    if (last.current) {
      ctx.moveTo(last.current[0], last.current[1]);
      ctx.lineTo(x, y);
      ctx.stroke();
    } else {
      ctx.arc(x, y, BRUSH, 0, Math.PI * 2);
      ctx.fill();
    }
    last.current = [x, y];
    if (!frame.current) frame.current = requestAnimationFrame(publish);
  };

  const onDown = (e: React.PointerEvent) => {
    drawing.current = true;
    last.current = null;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setPhase("painting");
    setPainted(true);
    stamp(e.clientX, e.clientY);
  };
  const onMove = (e: React.PointerEvent) => {
    if (drawing.current) stamp(e.clientX, e.clientY);
  };
  const onUp = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    publish();
    setPhase("rendered");
    if (prefersReducedMotion()) return setReveal(1);
    const start = performance.now();
    setReveal(0);
    const tick = (t: number) => {
      const r = revealAt(t, start, 650);
      setReveal(r);
      if (r < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  const clear = () => {
    const ctx = maskRef.current?.getContext("2d");
    ctx?.clearRect(0, 0, MASK_W, MASK_H);
    setMask(null);
    setPainted(false);
    setPhase("idle");
  };

  const maskStyle: React.CSSProperties | undefined = mask
    ? { WebkitMaskImage: `url(${mask})`, maskImage: `url(${mask})`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%" }
    : undefined;

  return (
    <div className="flex h-full flex-col">
      <div
        ref={areaRef}
        className="relative aspect-video w-full cursor-crosshair touch-none select-none overflow-hidden"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        role="img"
        aria-label={`Paint over the render to change only that area: ${V1.title}, recladded in charred timber inside the mask`}
      >
        <RenderImage id={V1.id} alt="" lazy className="absolute inset-0" />
        {mask && (
          <div className="absolute inset-0" style={maskStyle}>
            {phase === "painting" ? (
              <div className="absolute inset-0 bg-cerion-accent/45" />
            ) : (
              <RenderImage id={MASK_EDIT.id} alt="" lazy reveal={reveal} className="absolute inset-0" />
            )}
          </div>
        )}
        {!painted && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/65 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm">Paint over the upper, timber-clad volume</span>
          </div>
        )}
        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
          {phase === "rendered" ? `${V1.label} + masked edit` : V1.label}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 px-5 py-3 text-xs text-white/55 sm:px-6">
        <span>{phase === "rendered" ? "Only the painted area was regenerated — the rest stays as it was." : "Everything outside the mask is left alone."}</span>
        <button type="button" onClick={clear} disabled={!painted} className="shrink-0 font-medium text-white/70 underline-offset-4 hover:text-white hover:underline disabled:opacity-30">
          Clear
        </button>
      </div>
    </div>
  );
}
