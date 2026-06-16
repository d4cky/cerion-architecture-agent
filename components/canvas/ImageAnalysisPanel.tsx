"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import { resolutionLabel, shortModelName } from "@/lib/ui/modelLabel";

type Channel = "luma" | "rgb";
type Theme = "light" | "dark";

const BINS = 256;
const SAMPLE_MAX = 320; // downscale longest edge to keep pixel math cheap
const CLIP = 4;         // bins from each end counted as clipped shadows/highlights

// Histogram bundle: 0..255 counts per channel + handy summary stats.
type Histo = {
  luma: number[]; r: number[]; g: number[]; b: number[];
  peak: number;
  meanLuma: number;      // 0..255
  shadowClip: number;    // 0..1 fraction near pure black
  highlightClip: number; // 0..1 fraction near pure white
};

function emptyBins() {
  return new Array(BINS).fill(0);
}

// Pure pixel math on the output image (see docs/research/architect-analytics.md §1).
function computeHistogram(img: HTMLImageElement): Histo | null {
  const { naturalWidth: w, naturalHeight: h } = img;
  if (!w || !h) return null;

  const scale = Math.min(1, SAMPLE_MAX / Math.max(w, h));
  const sw = Math.max(1, Math.round(w * scale));
  const sh = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement("canvas");
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, sw, sh);

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, sw, sh).data; // throws if the image is CORS-tainted
  } catch {
    return null;
  }

  const luma = emptyBins(), r = emptyBins(), g = emptyBins(), b = emptyBins();
  let sum = 0;
  const total = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const rv = data[i], gv = data[i + 1], bv = data[i + 2];
    r[rv]++; g[gv]++; b[bv]++;
    // Rec. 601 luma — perceptually weighted brightness.
    const l = (0.299 * rv + 0.587 * gv + 0.114 * bv) | 0;
    luma[l]++;
    sum += l;
  }

  let peak = 0, shadow = 0, highlight = 0;
  for (let i = 0; i < BINS; i++) {
    peak = Math.max(peak, luma[i], r[i], g[i], b[i]);
    if (i < CLIP) shadow += luma[i];
    if (i >= BINS - CLIP) highlight += luma[i];
  }
  return {
    luma, r, g, b,
    peak: peak || 1,
    meanLuma: sum / total,
    shadowClip: shadow / total,
    highlightClip: highlight / total,
  };
}

// Plain-language read of the exposure so non-technical users get the gist.
function exposureRead(h: Histo): { text: string; tone: "ok" | "warn" } {
  const shadow = h.shadowClip > 0.06;
  const highlight = h.highlightClip > 0.04;
  if (shadow && highlight) return { text: "High contrast — shadows and highlights are clipping", tone: "warn" };
  if (shadow) return { text: "Shadows are crushed — detail lost in the darks", tone: "warn" };
  if (highlight) return { text: "Highlights are blown — detail lost in the brights", tone: "warn" };
  if (h.meanLuma < 70) return { text: "Overall dark / low-key exposure", tone: "ok" };
  if (h.meanLuma > 185) return { text: "Overall bright / high-key exposure", tone: "ok" };
  return { text: "Well-balanced exposure", tone: "ok" };
}

function HistogramChart({ histo, channel, theme }: { histo: Histo; channel: Channel; theme: Theme }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth || 256;
    const ch = canvas.clientHeight || 96;
    canvas.width = cw * dpr;
    canvas.height = ch * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cw, ch);

    const colW = cw / BINS;
    const draw = (bins: number[], style: string, mode: GlobalCompositeOperation) => {
      ctx.globalCompositeOperation = mode;
      ctx.fillStyle = style;
      for (let i = 0; i < BINS; i++) {
        const barH = (bins[i] / histo.peak) * ch;
        if (barH <= 0) continue;
        ctx.fillRect(i * colW, ch - barH, Math.max(colW, 0.75), barH);
      }
    };

    if (channel === "luma") {
      draw(histo.luma, theme === "dark" ? "rgba(228, 228, 231, 0.9)" : "rgba(82, 82, 91, 0.85)", "source-over");
    } else {
      // Additive blend so overlapping channels read as a natural RGB histogram.
      draw(histo.r, "rgba(239, 68, 68, 0.85)", "lighter");
      draw(histo.g, "rgba(34, 197, 94, 0.85)", "lighter");
      draw(histo.b, "rgba(59, 130, 246, 0.85)", "lighter");
    }
    ctx.globalCompositeOperation = "source-over";
  }, [histo, channel, theme]);

  return <canvas ref={canvasRef} className="h-24 w-full rounded-md bg-neutral-900" />;
}

type Spec = { category: string; details: string };

// Declared / derived render specs — provenance, not a calibrated simulation
// (see docs/research/architect-analytics.md §3).
function buildSpecs(
  current: RenderVersion,
  natural: { w: number; h: number } | null,
  format: string | null,
): Spec[] {
  const dims = natural
    ? `${natural.w}×${natural.h}px · ${resolutionLabel(current.resolution)}${
        current.aspect_ratio ? ` · ${current.aspect_ratio}` : ""
      }`
    : resolutionLabel(current.resolution);
  const model = shortModelName(current.model_used);
  return [
    { category: "Dimensions & Resolution", details: dims },
    { category: "Output Format", details: format ?? "—" },
    { category: "Model", details: model || "—" },
    { category: "Camera Settings", details: "Declared in prompt — field of view, focal length, perspective." },
    { category: "Lighting Properties", details: "Declared in prompt — color temperature, atmosphere, global illumination." },
    { category: "Material Textures", details: "Declared in prompt — reflection, roughness, refraction." },
  ];
}

function parseFormat(url?: string): string | null {
  if (!url) return null;
  const m = url.split("?")[0].match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toUpperCase() : null;
}

// Theme-aware class bundles so the panel reads well on light pages and the dark compare modal.
function palette(theme: Theme) {
  const dark = theme === "dark";
  return {
    shell: dark ? "border-white/10" : "border-neutral-200",
    header: dark ? "text-white/80" : "text-neutral-700",
    chevron: dark ? "text-white/40" : "text-neutral-400",
    divider: dark ? "border-white/10" : "border-neutral-200",
    label: dark ? "text-white/40" : "text-neutral-500",
    toggleBorder: dark ? "border-white/15" : "border-neutral-200",
    toggleActive: dark ? "bg-white text-neutral-950" : "bg-neutral-800 text-white",
    toggleIdle: dark ? "text-white/60 hover:bg-white/10" : "text-neutral-500 hover:bg-neutral-100",
    chip: dark ? "bg-white/5 text-white/70" : "bg-neutral-100 text-neutral-600",
    axis: dark ? "text-white/35" : "text-neutral-400",
    specDivide: dark ? "divide-white/5" : "divide-neutral-100",
    specKey: dark ? "text-white/75" : "text-neutral-700",
    specVal: dark ? "text-white/50" : "text-neutral-500",
    skeleton: dark ? "bg-white/5" : "bg-neutral-100",
    empty: dark ? "bg-white/5 text-white/40" : "bg-neutral-50 text-neutral-400",
    readOk: dark ? "text-white/70" : "text-neutral-600",
    readWarn: dark ? "text-amber-300" : "text-amber-600",
  };
}

function StatChip({ label, value, theme }: { label: string; value: string; theme: Theme }) {
  const p = palette(theme);
  return (
    <span className={`rounded-md px-2 py-1 text-[10px] tabular-nums ${p.chip}`}>
      <span className="opacity-70">{label} </span>
      <span className="font-medium">{value}</span>
    </span>
  );
}

// Collapsible analysis panel: real histogram + plain-language read + declared specs.
export function ImageAnalysisPanel({
  current,
  signedUrl,
  theme = "light",
  defaultOpen = false,
}: {
  current: RenderVersion;
  signedUrl: string;
  theme?: Theme;
  defaultOpen?: boolean;
}) {
  const p = palette(theme);
  const [open, setOpen] = useState(defaultOpen);
  const [channel, setChannel] = useState<Channel>("luma");
  const [histo, setHisto] = useState<Histo | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState(false);

  const format = useMemo(() => parseFormat(signedUrl), [signedUrl]);

  // Reset analysis state when the underlying image changes (render-phase, no effect).
  const [prevUrl, setPrevUrl] = useState(signedUrl);
  if (signedUrl !== prevUrl) {
    setPrevUrl(signedUrl);
    setHisto(null);
    setError(false);
  }

  // Sample pixels from a fresh CORS-enabled image once the panel is opened.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      const h = computeHistogram(img);
      if (h) setHisto(h);
      else setError(true);
    };
    img.onerror = () => !cancelled && setError(true);
    img.src = signedUrl;
    return () => { cancelled = true; };
  }, [open, signedUrl]);

  const specs = useMemo(() => buildSpecs(current, natural, format), [current, natural, format]);
  const read = histo ? exposureRead(histo) : null;

  return (
    <div className={`rounded-xl border ${p.shell}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium ${p.header}`}
        aria-expanded={open}
      >
        <span>Image analysis</span>
        <span className={p.chevron}>{open ? "Hide ▾" : "Show ▸"}</span>
      </button>

      {open && (
        <div className={`space-y-4 border-t ${p.divider} p-3`}>
          {/* Histogram */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className={`text-[11px] font-medium uppercase tracking-wide ${p.label}`}>
                Brightness histogram
              </span>
              <div className={`flex overflow-hidden rounded-full border text-[11px] ${p.toggleBorder}`}>
                {(["luma", "rgb"] as Channel[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setChannel(c)}
                    className={`px-2.5 py-0.5 transition-colors ${channel === c ? p.toggleActive : p.toggleIdle}`}
                  >
                    {c === "luma" ? "Luminance" : "RGB"}
                  </button>
                ))}
              </div>
            </div>

            {histo ? (
              <HistogramChart histo={histo} channel={channel} theme={theme} />
            ) : error ? (
              <p className={`rounded-md px-3 py-4 text-center text-[11px] ${p.empty}`}>
                Histogram unavailable for this image.
              </p>
            ) : (
              <div className={`h-24 w-full animate-pulse rounded-md ${p.skeleton}`} />
            )}

            <div className={`flex justify-between px-0.5 text-[10px] ${p.axis}`}>
              <span>Shadows</span>
              <span>Midtones</span>
              <span>Highlights</span>
            </div>

            {read && histo && (
              <div className="space-y-2">
                <p className={`text-[11px] font-medium ${read.tone === "warn" ? p.readWarn : p.readOk}`}>
                  {read.text}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <StatChip label="Avg" value={`${Math.round((histo.meanLuma / 255) * 100)}%`} theme={theme} />
                  <StatChip label="Clipped shadows" value={`${(histo.shadowClip * 100).toFixed(1)}%`} theme={theme} />
                  <StatChip label="Clipped highlights" value={`${(histo.highlightClip * 100).toFixed(1)}%`} theme={theme} />
                </div>
              </div>
            )}
          </div>

          {/* Specifications */}
          <div className="space-y-1.5">
            <span className={`text-[11px] font-medium uppercase tracking-wide ${p.label}`}>
              Specifications
            </span>
            <dl className={`divide-y text-[11px] ${p.specDivide}`}>
              {specs.map((s) => (
                <div key={s.category} className="flex gap-3 py-1.5">
                  <dt className={`w-32 shrink-0 font-medium ${p.specKey}`}>{s.category}</dt>
                  <dd className={p.specVal}>{s.details}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
