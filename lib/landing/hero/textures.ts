// Procedural surface textures for the hero pavilion, painted on canvases at start-up — no image
// files to download, and the same pixels in the live scene and the offline stills.
//
// Every texture is a tileable pattern for a known real-world size (`TILE_M`), mapped with
// world-space UVs (see `boxUV` in ./pavilion.ts), so a board is 20 cm tall on every wall.
import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from "three";

/** Real-world size, in metres, that one repeat of each texture covers. */
export const TILE_M = { concrete: 4, stone: 3, timber: 2, deck: 3, grass: 8 } as const;

// ── Deterministic noise ────────────────────────────────────────────────────────────────────────
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Tileable value noise on an n×n lattice (wraps at the edges). */
function lattice(n: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed);
  const g = Float32Array.from({ length: n * n }, () => r());
  const at = (i: number, j: number) => g[((j % n) + n) % n * n + (((i % n) + n) % n)];
  return (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
    return a + (b - a) * v;
  };
}

/** Tileable fBm in [0, 1] over the unit square (x, y ∈ [0, 1)). */
function fbm(seed: number, base = 4, octaves = 5): (x: number, y: number) => number {
  const layers = Array.from({ length: octaves }, (_, o) => ({ n: base << o, f: lattice(base << o, seed + o * 101) }));
  return (x, y) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (const { n, f } of layers) {
      sum += f(x * n, y * n) * amp;
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

// ── Canvas plumbing ────────────────────────────────────────────────────────────────────────────
function paint(size: number, fn: (x: number, y: number) => [number, number, number, number?]): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [r, g, b, a = 1] = fn(x / size, y / size);
      const i = (y * size + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, r * 255));
      img.data[i + 1] = Math.max(0, Math.min(255, g * 255));
      img.data[i + 2] = Math.max(0, Math.min(255, b * 255));
      img.data[i + 3] = Math.max(0, Math.min(255, a * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** One pass over the pixels for both maps: `fn` returns [r, g, b, roughness]. */
function paintMaps(size: number, fn: (x: number, y: number) => [number, number, number, number]): SurfaceMaps {
  let n = 0;
  const cache = new Float32Array(size * size);
  const map = paint(size, (x, y) => {
    const [r, g, b, ro] = fn(x, y);
    cache[n++] = ro;
    return [r, g, b];
  });
  let i = 0;
  const roughness = paint(size, () => {
    const v = cache[i++];
    return [v, v, v];
  });
  return { map: texture(map, true), roughnessMap: texture(roughness, false) };
}

function texture(canvas: HTMLCanvasElement, color: boolean): Texture {
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  return t;
}

export interface SurfaceMaps {
  /** Albedo modulation (near white), multiplied onto the material colour. */
  map: Texture;
  /** Roughness variation (G channel read by three). */
  roughnessMap: Texture;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Board-formed concrete: 20 cm boards, per-board tone, fine grain, tie holes, rain streaks. */
export function concreteMaps(size = 384): SurfaceMaps {
  const grain = fbm(11, 16, 4);
  const cloud = fbm(12, 2, 4);
  const streak = lattice(64, 13);
  const boards = TILE_M.concrete / 0.2;
  const boardTone = rng(14);
  const tones = Array.from({ length: boards }, () => boardTone());
  const value = (x: number, y: number) => {
    const b = Math.floor(y * boards);
    const inBoard = y * boards - b;
    const seam = 1 - 0.12 * (1 - smooth(0, 0.03, inBoard)) - 0.06 * smooth(0.97, 1, inBoard);
    // Tie holes on a 0.6 m grid, offset every other board row.
    const tx = (x * TILE_M.concrete) / 0.6;
    const ty = (y * TILE_M.concrete) / 0.6;
    const hole = Math.hypot(tx - Math.round(tx), ty - Math.round(ty)) < 0.035 ? 0.72 : 1;
    const rain = 1 - 0.05 * Math.pow(streak(x * 64, y * 3), 3);
    return (0.9 + (tones[b] - 0.5) * 0.06 + (grain(x, y) - 0.5) * 0.12 + (cloud(x, y) - 0.5) * 0.1) * seam * hole * rain;
  };
  return paintMaps(size, (x, y) => {
    const v = value(x, y);
    return [v, v * 0.99, v * 0.97, 0.72 - (v - 0.9) * 0.6];
  });
}

/** Stacked stone: 60 × 30 cm blocks, running bond, recessed joints, per-block tone. */
export function stoneMaps(size = 256): SurfaceMaps {
  const grain = fbm(21, 16, 4);
  const cols = TILE_M.stone / 0.6;
  const rows = TILE_M.stone / 0.3;
  const r = rng(22);
  const tone = Array.from({ length: cols * rows }, () => r());
  const value = (x: number, y: number) => {
    const row = Math.floor(y * rows);
    const ox = row % 2 ? 0.5 / cols : 0;
    const cx = ((x + ox) % 1) * cols;
    const col = Math.floor(cx);
    const fx = cx - col;
    const fy = y * rows - row;
    const joint = Math.min(smooth(0, 0.035, fx), smooth(0, 0.035, 1 - fx), smooth(0, 0.07, fy), smooth(0, 0.07, 1 - fy));
    const t = tone[row * cols + col];
    return (0.62 + 0.38 * joint) * (0.86 + t * 0.2 + (grain(x, y) - 0.5) * 0.14);
  };
  return paintMaps(size, (x, y) => {
    const v = value(x, y);
    return [v, v * 0.97, v * 0.93, 0.88 - (v - 0.8) * 0.2];
  });
}

/** Timber: vertical grain, knots, board-to-board tone. Mapped so grain runs up the battens. */
export function timberMaps(size = 256): SurfaceMaps {
  const n = lattice(8, 31);
  const fine = fbm(32, 32, 3);
  const r = rng(33);
  const boards = 10;
  const tone = Array.from({ length: boards }, () => r());
  const value = (x: number, y: number) => {
    const b = Math.floor(x * boards);
    const warp = n(x * 8, y * 2) * 0.6;
    const rings = 0.5 + 0.5 * Math.sin((x * boards * 14 + warp * 6) * Math.PI);
    return 0.72 + tone[b] * 0.18 + rings * 0.1 + (fine(x, y) - 0.5) * 0.12;
  };
  return paintMaps(size, (x, y) => {
    const v = value(x, y);
    return [v, v * 0.95, v * 0.88, 0.62 + (1 - v) * 0.4];
  });
}

/** Deck: 15 cm boards running along x, staggered end joints, weathered tone. */
export function deckMaps(size = 384): SurfaceMaps {
  const fine = fbm(41, 32, 3);
  const r = rng(42);
  const rows = TILE_M.deck / 0.15;
  const lengths = Array.from({ length: rows }, () => 0.3 + r() * 0.5);
  const offsets = Array.from({ length: rows }, () => r());
  const tones = Array.from({ length: rows * 4 }, () => r());
  const value = (x: number, y: number) => {
    const row = Math.floor(y * rows);
    const fy = y * rows - row;
    const along = (x + offsets[row]) / lengths[row];
    const seg = Math.floor(along);
    const fx = along - seg;
    const gap = Math.min(smooth(0, 0.06, fy), smooth(0, 0.06, 1 - fy), smooth(0, 0.004 / lengths[row], fx));
    const t = tones[row * 4 + (((seg % 4) + 4) % 4)];
    return (0.55 + 0.45 * gap) * (0.82 + t * 0.16 + (fine(x * 4, y) - 0.5) * 0.1);
  };
  return paintMaps(size, (x, y) => {
    const v = value(x, y);
    return [v, v * 0.97, v * 0.92, 0.8 + (0.9 - v) * 0.3];
  });
}

/** Lawn: clumpy green-brown fBm at 8 m. */
export function grassMaps(size = 256): SurfaceMaps {
  const clump = fbm(51, 8, 5);
  const blade = fbm(52, 64, 2);
  return paintMaps(size, (x, y) => {
    const dry = smooth(0.55, 0.75, clump(x, y));
    const v = 0.75 + (blade(x, y) - 0.5) * 0.35;
    return [v * (0.9 + dry * 0.25), v * (1 - dry * 0.08), v * (0.85 - dry * 0.1), 0.95];
  });
}

export interface PavilionMaps {
  concrete: SurfaceMaps;
  stone: SurfaceMaps;
  timber: SurfaceMaps;
  deck: SurfaceMaps;
  grass: SurfaceMaps;
  foliage: Texture;
}

/**
 * Paint every texture the pavilion uses, yielding to the browser between them so start-up is a
 * few short tasks instead of one long one (the loader and scrolling stay responsive).
 */
export async function paintPavilionMaps(): Promise<PavilionMaps> {
  const yieldToBrowser = () => new Promise<void>((r) => setTimeout(r, 0));
  const concrete = concreteMaps();
  await yieldToBrowser();
  const stone = stoneMaps();
  const timber = timberMaps();
  await yieldToBrowser();
  const deck = deckMaps();
  await yieldToBrowser();
  const grass = grassMaps();
  const foliage = foliageTexture();
  return { concrete, stone, timber, deck, grass, foliage };
}

/**
 * A card of foliage: a clump of small leaves with an alpha cut-out, for the trees and shrubs.
 * Irregular silhouettes with gaps are what make dusk trees read as trees rather than blobs.
 */
export function foliageTexture(size = 256): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  const r = rng(61);
  const cx = size / 2;
  for (let i = 0; i < 420; i++) {
    // Leaves thin out toward the edge of the clump, so cards overlap without hard borders.
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.7) * size * 0.46;
    const x = cx + Math.cos(a) * d;
    const y = cx + Math.sin(a) * d * 0.9;
    const len = size * (0.03 + r() * 0.035);
    const shade = 0.55 + r() * 0.45;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r() * Math.PI * 2);
    ctx.fillStyle = `rgb(${Math.round(70 * shade)}, ${Math.round(98 * shade)}, ${Math.round(52 * shade)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, len * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  return t;
}
