// Mask raster helpers. The mask lives on a 2D canvas where painted pixels are
// opaque white (alpha>0) and unpainted are transparent. These operations work
// directly on ImageData so they're cheap to snapshot for undo/redo.

export function createMaskCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

/** Morphological grow (dilate) or shrink (erode) of the mask alpha by `radius` px. */
export function growShrink(src: ImageData, radius: number): ImageData {
  if (radius === 0) return src;
  const grow = radius > 0;
  const r = Math.abs(Math.round(radius));
  const { width: w, height: h, data } = src;
  // Read alpha into a flat array.
  const a = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) a[i] = data[i * 4 + 3];

  // Separable two-pass (horizontal then vertical) min/max filter — approximates
  // a square structuring element, which is plenty for selection feathering.
  const pass = (input: Uint8ClampedArray, horizontal: boolean): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let val = grow ? 0 : 255;
        for (let k = -r; k <= r; k++) {
          const xx = horizontal ? x + k : x;
          const yy = horizontal ? y : y + k;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const v = input[yy * w + xx];
          val = grow ? Math.max(val, v) : Math.min(val, v);
        }
        out[y * w + x] = val;
      }
    }
    return out;
  };

  const result = pass(pass(a, true), false);
  const out = new ImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    out.data[i * 4] = 255;
    out.data[i * 4 + 1] = 255;
    out.data[i * 4 + 2] = 255;
    out.data[i * 4 + 3] = result[i];
  }
  return out;
}

/** One selection layer in the mask stack. */
export interface CompositeLayer {
  data: ImageData | null;          // painted alpha (white=selected), or empty
  visible: boolean;
  mode: "add" | "subtract";        // union into / cut out of the running selection
  invert: boolean;                 // use the layer's complement
}

/**
 * Flatten a stack of selection layers (bottom→top) into a single white-on-
 * transparent mask canvas. "add" unions the layer into the selection; "subtract"
 * removes it. Per-layer invert flips that layer's alpha first.
 */
export function compositeLayers(layers: CompositeLayer[], width: number, height: number): HTMLCanvasElement {
  const n = width * height;
  const acc = new Uint8ClampedArray(n);
  for (const layer of layers) {
    if (!layer.visible || !layer.data) continue;
    const d = layer.data.data;
    for (let i = 0; i < n; i++) {
      let a = d[i * 4 + 3];
      if (layer.invert) a = 255 - a;
      acc[i] = layer.mode === "subtract"
        ? Math.round(acc[i] * (1 - a / 255))
        : Math.max(acc[i], a);
    }
  }
  const c = createMaskCanvas(width, height);
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(width, height);
  for (let i = 0; i < n; i++) {
    img.data[i * 4] = 255;
    img.data[i * 4 + 1] = 255;
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = acc[i];
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Colorize a white-on-transparent mask into an RGBA overlay canvas. */
export function tintMask(src: HTMLCanvasElement, r: number, g: number, b: number, opacity: number): HTMLCanvasElement {
  const { width: w, height: h } = src;
  const data = src.getContext("2d")!.getImageData(0, 0, w, h);
  const out = createMaskCanvas(w, h);
  const octx = out.getContext("2d")!;
  const od = octx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    od.data[i * 4] = r;
    od.data[i * 4 + 1] = g;
    od.data[i * 4 + 2] = b;
    od.data[i * 4 + 3] = data.data[i * 4 + 3] * opacity;
  }
  octx.putImageData(od, 0, 0);
  return out;
}

/** Invert the selected/unselected regions. */
export function invertMask(src: ImageData): ImageData {
  const out = new ImageData(src.width, src.height);
  for (let i = 0; i < src.width * src.height; i++) {
    out.data[i * 4] = 255;
    out.data[i * 4 + 1] = 255;
    out.data[i * 4 + 2] = 255;
    out.data[i * 4 + 3] = 255 - src.data[i * 4 + 3];
  }
  return out;
}

/** True when nothing is painted (used to disable "apply to selection"). */
export function isMaskEmpty(src: ImageData): boolean {
  for (let i = 3; i < src.data.length; i += 4) {
    if (src.data[i] > 0) return false;
  }
  return true;
}

/**
 * Bake the mask to a PNG data URL with optional feather (gaussian-ish blur).
 * Output is white-on-transparent so it doubles as both a preview overlay and a
 * masked-fill model mask.
 */
export function maskToDataUrl(canvas: HTMLCanvasElement, feather = 0, maxDim = 0): string {
  const scale = maxDim > 0 ? Math.min(1, maxDim / Math.max(canvas.width, canvas.height)) : 1;
  if (scale >= 1 && feather <= 0) return canvas.toDataURL("image/png");
  const out = createMaskCanvas(Math.round(canvas.width * scale), Math.round(canvas.height * scale));
  const ctx = out.getContext("2d")!;
  if (feather > 0) ctx.filter = `blur(${feather * scale}px)`;
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** Return a feathered (blurred-alpha) copy of the mask canvas for live preview. */
export function featherCanvas(canvas: HTMLCanvasElement, feather: number): HTMLCanvasElement {
  if (feather <= 0) return canvas;
  const out = createMaskCanvas(canvas.width, canvas.height);
  const ctx = out.getContext("2d")!;
  ctx.filter = `blur(${feather}px)`;
  ctx.drawImage(canvas, 0, 0);
  return out;
}

/** Fraction (0..1) of the image covered by the selection. */
export function maskCoverage(data: ImageData): number {
  let on = 0;
  const n = data.width * data.height;
  for (let i = 3; i < data.data.length; i += 4) if (data.data[i] > 8) on++;
  return n === 0 ? 0 : on / n;
}

/** Load a data URL back into an ImageData (for reopening a saved recipe). */
export function dataUrlToImageData(dataUrl: string, w: number, h: number): Promise<ImageData> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const c = createMaskCanvas(w, h);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0, w, h);
      resolve(ctx.getImageData(0, 0, w, h));
    };
    img.onerror = () => reject(new Error("mask image load failed"));
    img.src = dataUrl;
  });
}
