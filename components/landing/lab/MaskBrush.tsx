"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { CLAD_CHANGES_URL, CLAD_REGION_URL, FILL_MATERIALS, V1 } from "@/lib/landing/session";
import { prefersReducedMotion } from "@/components/landing/useSectionProgress";
import { revealAt } from "@/lib/landing/reveal";
import { maskStats } from "@/lib/landing/lab";

/**
 * Paint over part of the image; only that part changes. The brush draws into a small mask canvas
 * that becomes a CSS mask over the re-clad version, so the painted region resolves in render passes
 * and everything outside it stays exactly as it was — by construction, which "Show changes" proves
 * pixel by pixel. Pick the material first or after; Auto-select paints the timber fins for you, and
 * a stroke that misses them says so instead of pretending something changed.
 */
const MASK_W = 160;
const MASK_H = 90;
const BRUSH = 10; // mask pixels

type Phase = "idle" | "painting" | "rendered";

export function MaskBrush() {
  const areaRef = useRef<HTMLDivElement>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const regionPx = useRef<Uint8ClampedArray | null>(null);
  const drawing = useRef(false);
  const last = useRef<[number, number] | null>(null);
  const frame = useRef(0);
  const [mask, setMask] = useState<string | null>(null);
  const [painted, setPainted] = useState(false);
  const [reveal, setReveal] = useState(1);
  const [phase, setPhase] = useState<Phase>("idle");
  const [material, setMaterial] = useState(0);
  const [showChanges, setShowChanges] = useState(false);
  const [stats, setStats] = useState<ReturnType<typeof maskStats> | null>(null);

  useEffect(() => {
    const c = document.createElement("canvas");
    c.width = MASK_W;
    c.height = MASK_H;
    maskRef.current = c;
    // The cladding region: what a material change can touch. Tiny (160×90), read once.
    const img = new Image();
    img.onload = () => {
      const r = document.createElement("canvas");
      r.width = MASK_W;
      r.height = MASK_H;
      const ctx = r.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, MASK_W, MASK_H);
      regionPx.current = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
    };
    img.src = CLAD_REGION_URL;
  }, []);

  const publish = useCallback(() => {
    frame.current = 0;
    if (maskRef.current) setMask(maskRef.current.toDataURL());
  }, []);

  const animateReveal = () => {
    if (prefersReducedMotion()) return setReveal(1);
    setReveal(0);
    // Timed from the first frame's own timestamp, so progress starts at exactly 0.
    let start: number | null = null;
    const tick = (t: number) => {
      start ??= t;
      const r = revealAt(t, start, 650);
      setReveal(r);
      if (r < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  /** The mask is done: work out what it changes, then render the fill into it. */
  const finish = () => {
    publish();
    const ctx = maskRef.current?.getContext("2d");
    if (ctx) setStats(maskStats(ctx.getImageData(0, 0, MASK_W, MASK_H).data, regionPx.current));
    setPhase("rendered");
    animateReveal();
  };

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
    setStats(null);
    stamp(e.clientX, e.clientY);
  };
  const onMove = (e: React.PointerEvent) => {
    if (drawing.current) stamp(e.clientX, e.clientY);
  };
  const onUp = () => {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    finish();
  };

  /** Paint exactly the fins: the region a cladding change touches. */
  const autoSelect = () => {
    const ctx = maskRef.current?.getContext("2d");
    const region = regionPx.current;
    if (!ctx || !region) return;
    const out = ctx.createImageData(MASK_W, MASK_H);
    for (let i = 0; i < MASK_W * MASK_H; i++) {
      const on = region[i * 4] > 127;
      out.data[i * 4] = 255;
      out.data[i * 4 + 1] = 255;
      out.data[i * 4 + 2] = 255;
      out.data[i * 4 + 3] = on ? 255 : 0;
    }
    ctx.putImageData(out, 0, 0);
    setPainted(true);
    finish();
  };

  const pickMaterial = (i: number) => {
    setMaterial(i);
    if (phase === "rendered") animateReveal();
  };

  const clear = () => {
    const ctx = maskRef.current?.getContext("2d");
    ctx?.clearRect(0, 0, MASK_W, MASK_H);
    setMask(null);
    setPainted(false);
    setPhase("idle");
    setStats(null);
    setShowChanges(false);
  };

  const fill = FILL_MATERIALS[material];
  const maskStyle: React.CSSProperties | undefined = mask
    ? { WebkitMaskImage: `url(${mask})`, maskImage: `url(${mask})`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%" }
    : undefined;

  let status: React.ReactNode = "Paint over the timber fins, or let Auto-select find them. Everything outside the mask is left alone.";
  if (phase === "painting") status = "Painting the mask…";
  else if (phase === "rendered" && stats && !stats.onTarget)
    status = <span className="text-amber-300/90">Nothing to change there — the timber fins are at both ends of the upper volume. Try Auto-select.</span>;
  else if (phase === "rendered" && stats)
    status = (
      <>
        <span className="text-cerion-paper">{fill.label}</span> on {Math.max(0.1, stats.changed * 100).toFixed(1)}% of the image.{" "}
        <span className="text-emerald-300/90">Outside your mask: 0 pixels changed.</span>
      </>
    );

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
        aria-label={`Paint over the render to change only that area: ${V1.title}, re-clad in ${fill.label.toLowerCase()} inside the mask`}
      >
        <RenderImage id={V1.id} alt="" lazy className="absolute inset-0" />
        {mask && (
          <div className="absolute inset-0" style={maskStyle}>
            {phase === "painting" ? (
              <div className="absolute inset-0 bg-cerion-accent/45" />
            ) : (
              <>
                <RenderImage key={fill.id} id={fill.id} alt="" lazy reveal={reveal} className="absolute inset-0" />
                {showChanges && (
                  // eslint-disable-next-line @next/next/no-img-element -- a same-origin overlay, sized with the render
                  <img src={CLAD_CHANGES_URL} alt="" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
                )}
              </>
            )}
          </div>
        )}
        {!painted && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rounded-full bg-black/65 px-3.5 py-1.5 text-xs font-medium text-white backdrop-blur-sm">Paint over the timber fins</span>
          </div>
        )}
        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">
          {phase === "rendered" && stats?.onTarget ? `${V1.label} + ${fill.label.toLowerCase()}` : V1.label}
        </span>
      </div>

      <div className="space-y-2.5 px-5 py-3 sm:px-6">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Material for the painted area">
          {FILL_MATERIALS.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={i === material}
              onClick={() => pickMaterial(i)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                i === material ? "bg-cerion-paper text-cerion-stage" : "bg-white/[0.05] text-white/60 hover:text-white"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <p className="min-h-[2.5rem] text-xs leading-relaxed text-white/55" aria-live="polite">
          {status}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <button type="button" onClick={autoSelect} className="font-medium text-white/75 underline-offset-4 hover:text-white hover:underline">
            Auto-select fins
          </button>
          <label className={`flex items-center gap-1.5 ${phase === "rendered" && stats?.onTarget ? "text-white/70" : "pointer-events-none text-white/25"}`}>
            <input
              type="checkbox"
              checked={showChanges}
              onChange={(e) => setShowChanges(e.target.checked)}
              disabled={!(phase === "rendered" && stats?.onTarget)}
              className="h-3.5 w-3.5 accent-cerion-accent"
            />
            Show changed pixels
          </label>
          <button
            type="button"
            onClick={clear}
            disabled={!painted}
            className="ml-auto font-medium text-white/70 underline-offset-4 hover:text-white hover:underline disabled:opacity-30"
          >
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
