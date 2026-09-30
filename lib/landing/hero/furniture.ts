// Furniture and site dressing for the hero pavilion: a furnished ground floor (living, dining,
// kitchen, library), a bedroom in the upper lantern, a lived-in deck (lounge, fire bowl, loungers,
// dining under an umbrella, planters, lanterns) and a garden (bollard-lit path, pool light strip,
// grasses). Built from primitives and merged per material, so the whole set is a handful of draw
// calls. Coordinates are metres in the pavilion's frame (see ./pavilion.ts).
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, SphereGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type B = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];

function box([x0, x1, y0, y1, z0, z1]: B): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** A box tilted about its own centre around x (radians) — lounger backs, sloped cushions. */
function tilted(b: B, rx: number): BufferGeometry {
  const [x0, x1, y0, y1, z0, z1] = b;
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.rotateX(rx);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

function cyl(x: number, z: number, y0: number, y1: number, r: number, rTop = r, seg = 16): BufferGeometry {
  const g = new CylinderGeometry(rTop, r, y1 - y0, seg);
  g.translate(x, (y0 + y1) / 2, z);
  return g;
}

function ball(x: number, y: number, z: number, r: number): BufferGeometry {
  const g = new SphereGeometry(r, 14, 10);
  g.translate(x, y, z);
  return g;
}

/** Four thin legs under a rectangle [x0, x1] × [z0, z1], from y0 to y1. */
function legs(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, inset = 0.08, w = 0.05): BufferGeometry[] {
  return [
    [x0 + inset, z0 + inset],
    [x1 - inset, z0 + inset],
    [x0 + inset, z1 - inset],
    [x1 - inset, z1 - inset],
  ].map(([x, z]) => box([x - w / 2, x + w / 2, y0, y1, z - w / 2, z + w / 2]));
}

/** A dining chair at (x, z) on floor y, its back toward +z (facing -z) or -z (facing +z). */
function chair(x: number, z: number, y: number, facing: 1 | -1, out: Buckets) {
  const s = 0.23;
  out.wood.push(box([x - s, x + s, y + 0.44, y + 0.49, z - s, z + s]));
  const bz = z + facing * s;
  out.wood.push(box([x - s, x + s, y + 0.49, y + 0.95, bz - 0.03, bz + 0.03]));
  out.metal.push(...legs(x - s, x + s, z - s, z + s, y, y + 0.44, 0.03, 0.035));
}

export interface Buckets {
  fabric: BufferGeometry[];
  accent: BufferGeometry[];
  rug: BufferGeometry[];
  wood: BufferGeometry[];
  metal: BufferGeometry[];
  stone: BufferGeometry[];
  books: BufferGeometry[];
  glow: BufferGeometry[];
  fire: BufferGeometry[];
}

const empty = (): Buckets => ({ fabric: [], accent: [], rug: [], wood: [], metal: [], stone: [], books: [], glow: [], fire: [] });

/** A crown of foliage cards (potted plants, planters, grasses) — drawn with the trees. */
export interface PlantCrown {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  cards: number;
  card: number;
}

export interface Furnishings {
  /** Inside the glass: shown once the model has materials (see `interior` in pavilion.ts). */
  interior: Buckets;
  /** On the deck: part of the model, drawn in the sketch and risen with the massing. */
  exterior: Buckets;
  /** Garden lighting and path: part of the finished world only. */
  site: Buckets;
  plants: PlantCrown[];
  /** Pendant lamps: where the interior's warm light hangs. */
  pendants: { x: number; y: number; z: number }[];
}

/** Book spines along a shelf, with vertex colours in muted cloth tones. */
function shelfOfBooks(x0: number, x1: number, y: number, z0: number, z1: number, seed: number): BufferGeometry[] {
  const tones = [
    [0.55, 0.2, 0.16],
    [0.16, 0.24, 0.32],
    [0.72, 0.66, 0.52],
    [0.2, 0.3, 0.22],
    [0.42, 0.32, 0.24],
    [0.85, 0.82, 0.76],
  ];
  const out: BufferGeometry[] = [];
  let x = x0;
  let i = 0;
  while (x < x1 - 0.05) {
    const h = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    const r = h - Math.floor(h);
    const w = 0.03 + r * 0.04;
    const tall = 0.22 + r * 0.14;
    if (r > 0.9) {
      x += 0.12; // a gap
      i++;
      continue;
    }
    const g = box([x, x + w, y, y + tall, z0, z1]);
    const [cr, cg, cb] = tones[Math.floor(r * tones.length) % tones.length];
    const col = new Float32Array(g.getAttribute("position").count * 3);
    for (let k = 0; k < col.length; k += 3) col.set([cr, cg, cb], k);
    g.setAttribute("color", new Float32BufferAttribute(col, 3));
    out.push(g);
    x += w + 0.004;
    i++;
  }
  return out;
}

export function buildFurnishings(): Furnishings {
  const inn = empty();
  const ext = empty();
  const site = empty();
  const plants: PlantCrown[] = [];
  const F = 0.62; // ground-floor finished floor level
  const D = 0.5; // deck level

  // ── Living (west end) ──────────────────────────────────────────────────────────────────────────
  inn.rug.push(box([-18.6, -11.2, F, F + 0.02, -3.6, 2.6]));
  inn.fabric.push(box([-18.3, -13.1, F, F + 0.42, -3.3, -2.3])); // sofa seat
  inn.fabric.push(box([-18.3, -13.1, F + 0.42, F + 0.85, -3.3, -3.0])); // back
  inn.fabric.push(box([-18.3, -17.3, F, F + 0.42, -2.3, 1.3])); // chaise
  inn.fabric.push(box([-18.3, -18.0, F + 0.42, F + 0.85, -2.3, 1.3])); // chaise back
  inn.fabric.push(box([-13.3, -13.0, F, F + 0.6, -3.3, -2.3])); // arm
  inn.accent.push(tilted([-16.8, -16.2, F + 0.42, F + 0.8, -3.05, -2.85], -0.25), tilted([-15.2, -14.6, F + 0.42, F + 0.8, -3.05, -2.85], -0.25));
  inn.wood.push(box([-16.4, -13.9, F + 0.34, F + 0.4, -1.4, 0.3])); // coffee table
  inn.metal.push(...legs(-16.4, -13.9, -1.4, 0.3, F, F + 0.34));
  for (const x of [-15.6, -13.9]) {
    inn.fabric.push(box([x - 0.45, x + 0.45, F, F + 0.4, 1.3, 2.2]), box([x - 0.45, x + 0.45, F + 0.4, F + 0.8, 1.95, 2.2]));
  }
  inn.metal.push(cyl(-18.9, -3.9, F, F + 1.65, 0.02), cyl(-18.9, -3.9, F, F + 0.03, 0.18));
  inn.glow.push(cyl(-18.9, -3.9, F + 1.55, F + 1.85, 0.22, 0.16));
  inn.wood.push(box([-12.6, -12.1, F, F + 0.5, -3.4, -2.9])); // side table
  inn.glow.push(ball(-12.35, F + 0.68, -3.15, 0.11));
  inn.stone.push(cyl(-19.2, 3.9, F, F + 0.6, 0.32, 0.38));
  plants.push({ x: -19.2, y: F + 1.5, z: 3.9, rx: 0.7, ry: 0.9, rz: 0.7, cards: 22, card: 0.8 });

  // ── Dining ─────────────────────────────────────────────────────────────────────────────────────
  inn.wood.push(box([-7.1, -0.9, F + 0.72, F + 0.78, -3.0, -1.5])); // table top
  inn.metal.push(...legs(-7.1, -0.9, -3.0, -1.5, F, F + 0.72, 0.25, 0.06));
  for (const x of [-6.3, -4.8, -3.2, -1.7]) {
    chair(x, -3.55, F, -1, inn);
    chair(x, -0.95, F, 1, inn);
  }
  inn.stone.push(box([-5.2, -2.8, F + 0.78, F + 0.8, -2.35, -2.15])); // runner
  inn.stone.push(cyl(-4.0, -2.25, F + 0.8, F + 1.05, 0.08, 0.11)); // vase

  // ── Kitchen ────────────────────────────────────────────────────────────────────────────────────
  inn.wood.push(box([1.0, 8.8, F, F + 0.88, -6.35, -5.7])); // back run
  inn.stone.push(box([0.95, 8.85, F + 0.88, F + 0.93, -6.38, -5.62]));
  inn.wood.push(box([1.0, 8.8, F + 1.55, F + 2.6, -6.38, -6.02])); // upper cabinets
  inn.glow.push(box([1.05, 8.75, F + 1.5, F + 1.53, -6.1, -6.05])); // under-cabinet strip
  inn.wood.push(box([8.9, 9.9, F, F + 2.6, -6.38, -5.6])); // tall column
  inn.wood.push(box([2.4, 7.2, F, F + 0.88, -3.1, -2.1])); // island
  inn.stone.push(box([2.3, 7.3, F + 0.88, F + 0.94, -3.2, -2.0]));
  for (const x of [3.1, 4.8, 6.5]) {
    inn.wood.push(cyl(x, -1.45, F + 0.68, F + 0.74, 0.19));
    inn.metal.push(cyl(x, -1.45, F, F + 0.68, 0.025));
  }

  // ── Library / study (east end) ─────────────────────────────────────────────────────────────────
  for (const y of [F, F + 0.62, F + 1.24, F + 1.86, F + 2.48, F + 3.1]) inn.wood.push(box([10.3, 13.7, y, y + 0.04, -6.35, -5.95]));
  for (const x of [10.3, 12.0, 13.66]) inn.wood.push(box([x - 0.02, x + 0.02, F, F + 3.14, -6.35, -5.95]));
  for (const [i, y] of [F + 0.04, F + 0.66, F + 1.28, F + 1.9, F + 2.52].entries()) {
    inn.books.push(...shelfOfBooks(10.35, 11.95, y, -6.3, -6.02, i * 3 + 1), ...shelfOfBooks(12.05, 13.62, y, -6.3, -6.02, i * 3 + 2));
  }
  inn.wood.push(box([10.8, 13.2, F + 0.72, F + 0.77, -3.6, -2.7]));
  inn.metal.push(...legs(10.8, 13.2, -3.6, -2.7, F, F + 0.72));
  chair(12.0, -2.2, F, 1, inn);
  inn.glow.push(cyl(11.2, -3.3, F + 0.77, F + 1.15, 0.08, 0.13));

  // ── Bedroom in the upper lantern (floor 4.67; glazing on the pool side) ─────────────────────────
  const U = 4.67;
  inn.wood.push(box([-8.9, -3.1, U, U + 0.3, 12.3, 15.0])); // bed base
  inn.fabric.push(box([-8.8, -3.2, U + 0.3, U + 0.55, 12.4, 14.9])); // mattress
  inn.accent.push(box([-8.8, -3.2, U + 0.55, U + 0.62, 13.6, 14.9])); // throw
  inn.fabric.push(box([-8.4, -6.2, U + 0.55, U + 0.72, 12.5, 12.9]), box([-5.8, -3.6, U + 0.55, U + 0.72, 12.5, 12.9]));
  inn.wood.push(box([-9.0, -3.0, U, U + 1.3, 12.1, 12.3])); // headboard
  for (const x of [-9.6, -2.4]) {
    inn.wood.push(box([x - 0.25, x + 0.25, U, U + 0.5, 12.3, 12.8]));
    inn.glow.push(cyl(x, 12.55, U + 0.5, U + 0.85, 0.09, 0.13));
  }
  inn.rug.push(box([-9.4, -2.6, U, U + 0.02, 14.6, 15.7]));

  // ── Deck: lounge under the west overhang ───────────────────────────────────────────────────────
  ext.fabric.push(box([-25.6, -21.4, D, D + 0.4, 5.5, 6.4]), box([-25.6, -21.4, D + 0.4, D + 0.8, 5.5, 5.8]));
  ext.fabric.push(box([-26.4, -25.6, D, D + 0.4, 5.5, 7.6]), box([-26.4, -26.1, D + 0.4, D + 0.8, 5.5, 7.6]));
  ext.accent.push(tilted([-24.4, -23.8, D + 0.4, D + 0.78, 5.72, 5.9], -0.25));
  ext.stone.push(box([-24.4, -22.6, D, D + 0.32, 6.8, 7.6])); // low table
  // Fire bowl
  ext.stone.push(cyl(-20.6, 7.2, D, D + 0.42, 0.55, 0.7, 24));
  ext.fire.push(cyl(-20.6, 7.2, D + 0.4, D + 0.95, 0.45, 0.02, 12));

  // ── Deck: two loungers facing the pool, in front of the stone core ──────────────────────────────
  for (const x of [15.6, 17.8]) {
    ext.wood.push(box([x - 0.35, x + 0.35, D + 0.25, D + 0.33, 5.9, 7.6]));
    ext.fabric.push(box([x - 0.33, x + 0.33, D + 0.33, D + 0.4, 6.4, 7.6]));
    ext.fabric.push(tilted([x - 0.33, x + 0.33, D + 0.35, D + 1.0, 5.75, 6.35], 0.55));
    ext.metal.push(...legs(x - 0.35, x + 0.35, 5.9, 7.6, D, D + 0.25, 0.05, 0.04));
  }
  ext.wood.push(box([16.45, 16.95, D, D + 0.45, 6.2, 6.7])); // side table between

  // ── Deck: dining under an umbrella at the east end ──────────────────────────────────────────────
  ext.wood.push(box([21.7, 24.9, D + 0.72, D + 0.78, -1.5, 1.3]));
  ext.metal.push(...legs(21.7, 24.9, -1.5, 1.3, D, D + 0.72, 0.2, 0.06));
  for (const z of [-0.8, 0.6]) {
    chair(21.2, z, D, -1, ext);
    chair(25.4, z, D, 1, ext);
  }
  ext.metal.push(cyl(23.3, -0.1, D, D + 2.6, 0.035));
  ext.fabric.push(cyl(23.3, -0.1, D + 2.35, D + 2.8, 1.9, 0.05, 20));

  // ── Deck: planters, lanterns ────────────────────────────────────────────────────────────────────
  for (const [x, z] of [
    [-26.1, -10.3],
    [25.1, -10.3],
    [25.1, 7.1],
    [-12.5, 7.3],
  ] as const) {
    ext.stone.push(box([x - 0.6, x + 0.6, D, D + 0.75, z - 0.6, z + 0.6]));
    plants.push({ x, y: D + 1.35, z, rx: 0.8, ry: 0.7, rz: 0.8, cards: 20, card: 0.75 });
  }
  for (const [x, z] of [
    [-19.5, 7.6],
    [-9.5, 7.6],
    [0.5, 7.6],
    [13.2, 7.6],
  ] as const) {
    ext.metal.push(box([x - 0.14, x + 0.14, D, D + 0.04, z - 0.14, z + 0.14]));
    ext.glow.push(box([x - 0.11, x + 0.11, D + 0.04, D + 0.38, z - 0.11, z + 0.11]));
  }

  // ── Garden: bollard-lit path from the west, light along the pool's edge, grasses ────────────────
  for (let i = 0; i < 6; i++) {
    const x = -30 - i * 3.2;
    site.stone.push(box([x - 0.7, x + 0.7, -0.02, 0.06, 1.2, 2.6]));
    const bz = i % 2 ? 0.4 : 3.4;
    site.metal.push(cyl(x, bz, 0, 0.75, 0.09));
    site.glow.push(cyl(x, bz, 0.62, 0.72, 0.1));
  }
  site.glow.push(box([-33.4, 39.4, 0.36, 0.38, 8.0, 8.03])); // pool edge light strip
  // Ornamental grasses along both long sides of the pool.
  for (let i = 0; i < 9; i++) {
    const z = 11 + i * 4.2 + Math.sin(i * 1.7) * 0.8;
    plants.push({ x: -35.8 + Math.sin(i * 2.1) * 0.4, y: 0.45, z, rx: 0.8, ry: 0.5, rz: 1.2, cards: 10, card: 0.7 });
    plants.push({ x: 41.8 + Math.sin(i * 1.3) * 0.4, y: 0.45, z: z + 1.5, rx: 0.8, ry: 0.5, rz: 1.2, cards: 10, card: 0.7 });
  }
  for (const [x, z] of [
    [-36.5, 14],
    [-37.2, 30],
    [42.5, 18],
    [43, 36],
  ] as const) {
    plants.push({ x, y: 0.5, z, rx: 1.1, ry: 0.55, rz: 1.1, cards: 14, card: 0.8 });
  }

  const pendants = [
    { x: -5.6, y: F + 1.95, z: -2.25 },
    { x: -4.0, y: F + 1.95, z: -2.25 },
    { x: -2.4, y: F + 1.95, z: -2.25 },
    { x: 3.8, y: F + 2.05, z: -2.6 },
    { x: 5.8, y: F + 2.05, z: -2.6 },
  ];
  for (const p of pendants) inn.metal.push(cyl(p.x, p.z, p.y + 0.18, 3.95, 0.008, 0.008, 4));

  return { interior: inn, exterior: ext, site, plants, pendants };
}

/** Merge a bucket list (null when empty — nothing to draw). */
export function mergeBucket(list: BufferGeometry[]): BufferGeometry | null {
  if (list.length === 0) return null;
  const hasColor = list.some((g) => g.getAttribute("color"));
  const norm = list.map((g) => {
    g.deleteAttribute("uv");
    if (!hasColor) g.deleteAttribute("color");
    return g.index ? g.toNonIndexed() : g;
  });
  return mergeGeometries(norm) as BufferGeometry;
}
