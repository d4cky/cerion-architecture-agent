import type { CurvePoint } from "./types";

/**
 * Build a 256-entry lookup table (0..1 output) from curve control points using
 * monotone cubic (Fritsch–Carlson) interpolation so the curve never overshoots
 * between points — the classic "no weird bumps" tone curve behavior.
 */
export function curveToLut(points: CurvePoint[]): Float32Array {
  const lut = new Float32Array(256);
  // Sort + clamp control points; guarantee endpoints exist.
  const pts = [...points].sort((a, b) => a.x - b.x);
  if (pts.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i / 255;
    return lut;
  }
  const xs = pts.map((p) => clamp01(p.x));
  const ys = pts.map((p) => clamp01(p.y));
  const n = xs.length;

  if (n === 1) {
    lut.fill(ys[0]);
    return lut;
  }

  // Slopes of secant lines.
  const dx = new Array(n - 1);
  const dy = new Array(n - 1);
  const slope = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(xs[i + 1] - xs[i], 1e-6);
    dy[i] = ys[i + 1] - ys[i];
    slope[i] = dy[i] / dx[i];
  }

  // Tangents (Fritsch–Carlson monotonicity-preserving).
  const m = new Array(n);
  m[0] = slope[0];
  m[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) m[i] = 0;
    else m[i] = (slope[i - 1] + slope[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const a = m[i] / slope[i];
      const b = m[i + 1] / slope[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const t = 3 / h;
        m[i] = t * a * slope[i];
        m[i + 1] = t * b * slope[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    while (seg < n - 2 && x > xs[seg + 1]) seg++;
    if (x <= xs[0]) {
      lut[i] = ys[0];
    } else if (x >= xs[n - 1]) {
      lut[i] = ys[n - 1];
    } else {
      const h = dx[seg];
      const t = (x - xs[seg]) / h;
      const t2 = t * t;
      const t3 = t2 * t;
      // Hermite basis.
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      lut[i] = clamp01(
        h00 * ys[seg] + h10 * h * m[seg] + h01 * ys[seg + 1] + h11 * h * m[seg + 1],
      );
    }
  }
  return lut;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Compose the master (rgb) curve with a per-channel curve into one 256-byte
 * table ready to upload as a GL texture row: out = perChannel(rgb(in)).
 */
export function composedLutBytes(rgb: Float32Array, channel: Float32Array): Uint8Array {
  const out = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const afterRgb = Math.round(rgb[i] * 255);
    out[i] = Math.round(channel[afterRgb] * 255);
  }
  return out;
}
