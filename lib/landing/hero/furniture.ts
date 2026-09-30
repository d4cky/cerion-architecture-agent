// Furniture and site dressing for the hero pavilion: a furnished ground floor (living, dining,
// kitchen, library), a bedroom in the upper lantern, a lived-in deck (lounge, fire bowl, loungers,
// dining under an umbrella, planters, lanterns) and a garden (bollard-lit path, pool ladder, grasses).
//
// Built the way the real pieces are: upholstery from rounded cushions on a frame, chairs from
// tapered legs, rails and stretchers, turned objects (vases, lamps, bowls, pots) lathed from a
// profile, cabinetry from doors with shadow gaps. Everything is merged per material, so the whole
// set is still a handful of draw calls. Coordinates are metres in the pavilion's frame (./pavilion.ts).
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type B = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
type V = [x: number, y: number, z: number];

// ── Primitives ─────────────────────────────────────────────────────────────────────────────────────

function box([x0, x1, y0, y1, z0, z1]: B): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/**
 * A rounded box centred at `c` with size `s`, optionally rotated (radians, XYZ) about its centre —
 * the cushion, the bevelled slab, the softened edge that separates furniture from blocks.
 */
function rb(c: V, s: V, r: number, rot?: V, seg = 2): BufferGeometry {
  const rad = Math.max(0.001, Math.min(r, s[0] / 2 - 0.001, s[1] / 2 - 0.001, s[2] / 2 - 0.001));
  const g = new RoundedBoxGeometry(s[0], s[1], s[2], seg, rad);
  if (rot) {
    if (rot[0]) g.rotateX(rot[0]);
    if (rot[1]) g.rotateY(rot[1]);
    if (rot[2]) g.rotateZ(rot[2]);
  }
  g.translate(...c);
  return g;
}

/** rb() from corner bounds. */
const rbb = ([x0, x1, y0, y1, z0, z1]: B, r: number, seg = 2) => rb([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0], r, undefined, seg);

const UP = new Vector3(0, 1, 0);
/** A tapered round member from `a` to `b` — legs, rails, stems, branches of lamps. */
function limb(a: V, b: V, r0: number, r1 = r0, seg = 10): BufferGeometry {
  const va = new Vector3(...a);
  const d = new Vector3(...b).sub(va);
  const len = d.length();
  const g = new CylinderGeometry(r1, r0, len, seg);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate(va.x + (b[0] - a[0]) / 2, va.y + (b[1] - a[1]) / 2, va.z + (b[2] - a[2]) / 2);
  return g;
}

/** A turned object from a [radius, height] profile, standing at (x, y, z). */
function lathe(profile: [number, number][], x: number, y: number, z: number, seg = 28): BufferGeometry {
  const g = new LatheGeometry(
    profile.map(([r, h]) => new Vector2(r, h)),
    seg,
  );
  g.translate(x, y, z);
  return g;
}

function disc(x: number, y: number, z: number, r: number, h: number, seg = 28): BufferGeometry {
  const g = new CylinderGeometry(r, r, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

function ball(x: number, y: number, z: number, r: number): BufferGeometry {
  const g = new SphereGeometry(r, 16, 12);
  g.translate(x, y, z);
  return g;
}

/** A horizontal ring (footrests, lamp rims). */
function ring(x: number, y: number, z: number, R: number, r: number): BufferGeometry {
  const g = new TorusGeometry(R, r, 8, 28);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Points along a quadratic Bézier, as consecutive limbs (arc lamps, the tap, ladder rails). */
function curve(p0: V, p1: V, p2: V, r: number, steps = 10): BufferGeometry[] {
  const pt = (t: number): V => {
    const u = 1 - t;
    return [0, 1, 2].map((i) => u * u * p0[i] + 2 * u * t * p1[i] + t * t * p2[i]) as V;
  };
  const out: BufferGeometry[] = [];
  for (let i = 0; i < steps; i++) out.push(limb(pt(i / steps), pt((i + 1) / steps), r, r, 8));
  return out;
}

/** Paint a geometry one flat vertex colour (for the vertex-coloured buckets: books, textiles). */
function tint(g: BufferGeometry, [r, gr, b]: V): BufferGeometry {
  const col = new Float32Array(g.getAttribute("position").count * 3);
  for (let k = 0; k < col.length; k += 3) col.set([r, gr, b], k);
  g.setAttribute("color", new Float32BufferAttribute(col, 3));
  return g;
}

const hash = (n: number) => {
  const h = Math.sin(n * 12.9898) * 43758.5453;
  return h - Math.floor(h);
};

// ── Buckets ────────────────────────────────────────────────────────────────────────────────────────

export interface Buckets {
  fabric: BufferGeometry[];
  accent: BufferGeometry[];
  rug: BufferGeometry[];
  wood: BufferGeometry[];
  metal: BufferGeometry[];
  stone: BufferGeometry[];
  leather: BufferGeometry[];
  ceramic: BufferGeometry[];
  brass: BufferGeometry[];
  /** Vertex-coloured: book spines. */
  books: BufferGeometry[];
  /** Vertex-coloured: cushions, throws and towels in their own colours (interior only). */
  textile: BufferGeometry[];
  glow: BufferGeometry[];
  fire: BufferGeometry[];
  /**
   * Simple boxes tracing each piece's silhouette, for the sketch's linework. The detailed pieces
   * are all soft edges and curves, which would draw as a mesh of lines; the sketch wants outlines.
   */
  outline: BufferGeometry[];
}

const empty = (): Buckets => ({
  fabric: [], accent: [], rug: [], wood: [], metal: [], stone: [], leather: [], ceramic: [], brass: [], books: [], textile: [], glow: [], fire: [], outline: [],
});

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
  /** Colour multiplier for this crown's leaves (defaults to neutral). */
  tint?: V;
}

export interface Furnishings {
  /** Inside the glass: shown once the model has materials (see `interior` in pavilion.ts). */
  interior: Buckets;
  /** On the deck: part of the model, drawn in the sketch and risen with the massing. */
  exterior: Buckets;
  /** Garden lighting, path and pool ladder: part of the finished world only. */
  site: Buckets;
  plants: PlantCrown[];
  /** Pendant lamps: where the interior's warm light hangs. */
  pendants: { x: number; y: number; z: number }[];
}

// Soft furnishing colours (vertex tints on a white base): ochre, sage, charcoal, rust, oat, ink.
const TEX = {
  ochre: [0.72, 0.52, 0.24] as V,
  sage: [0.5, 0.56, 0.44] as V,
  charcoal: [0.2, 0.2, 0.21] as V,
  rust: [0.6, 0.28, 0.18] as V,
  oat: [0.86, 0.8, 0.7] as V,
  ink: [0.16, 0.21, 0.3] as V,
  white: [0.93, 0.91, 0.87] as V,
};

// ── Pieces ─────────────────────────────────────────────────────────────────────────────────────────

/** Book spines along a shelf, in muted cloth tones, with the odd gap. */
function shelfOfBooks(x0: number, x1: number, y: number, z0: number, z1: number, seed: number): BufferGeometry[] {
  const tones: V[] = [
    [0.55, 0.2, 0.16],
    [0.16, 0.24, 0.32],
    [0.72, 0.66, 0.52],
    [0.2, 0.3, 0.22],
    [0.42, 0.32, 0.24],
    [0.85, 0.82, 0.76],
    [0.3, 0.28, 0.3],
  ];
  const out: BufferGeometry[] = [];
  let x = x0;
  let i = 0;
  while (x < x1 - 0.05) {
    const r = hash(seed * 7.13 + i * 3.1);
    const w = 0.025 + r * 0.04;
    const tall = 0.2 + hash(seed + i * 1.7) * 0.15;
    if (r > 0.92) {
      x += 0.14; // a gap
      i++;
      continue;
    }
    // Every so often a book leans on its neighbour.
    const lean = r > 0.86 ? 0.18 : 0;
    // Plain boxes: at shelf distance a rounded spine is invisible, and there are hundreds of them.
    const d = z1 - z0 - hash(i + seed) * 0.03;
    const g = new BoxGeometry(w, tall, d);
    if (lean) g.rotateZ(-lean);
    g.translate(x + w / 2 + (lean ? 0.03 : 0), y + tall / 2, z1 - d / 2);
    out.push(tint(g, tones[Math.floor(hash(seed * 3 + i) * tones.length) % tones.length]));
    x += w + 0.003 + lean * 0.3;
    i++;
  }
  return out;
}

/** A dining chair at (x, z) on floor y; `back` is the side (+1 = +z, -1 = -z) its backrest is on. */
function diningChair(x: number, z: number, y: number, back: 1 | -1, o: Buckets, seat: "fabric" | "leather" = "fabric") {
  const f = -back; // the side it faces
  const sy = y + 0.44;
  o.wood.push(rb([x, sy - 0.02, z], [0.46, 0.035, 0.44], 0.008, undefined, 2)); // seat frame
  o[seat].push(rb([x, sy + 0.02, z + back * 0.01], [0.43, 0.05, 0.41], 0.02, undefined, 2)); // pad
  for (const sx of [-1, 1]) {
    // Front legs taper to the floor; the back legs rake up into the backrest posts.
    o.wood.push(limb([x + sx * 0.19, y, z + f * 0.18], [x + sx * 0.2, sy - 0.03, z + f * 0.19], 0.014, 0.019));
    o.wood.push(limb([x + sx * 0.19, y, z + back * 0.2], [x + sx * 0.2, sy - 0.03, z + back * 0.2], 0.014, 0.019));
    o.wood.push(limb([x + sx * 0.2, sy - 0.03, z + back * 0.2], [x + sx * 0.2, y + 0.84, z + back * 0.25], 0.017, 0.013));
    o.wood.push(limb([x + sx * 0.19, y + 0.16, z + f * 0.18], [x + sx * 0.19, y + 0.16, z + back * 0.2], 0.009)); // side stretcher
  }
  // Curved top rail: three staves following the sitter's back.
  for (const k of [-1, 0, 1]) {
    o.wood.push(rb([x + k * 0.15, y + 0.77, z + back * (0.24 + Math.abs(k) * -0.025)], [0.17, 0.07, 0.022], 0.008, [0, k * 0.32 * back, 0], 2));
  }
}

/** A lounge armchair: timber frame, leather seat and back cushions. `back` as for diningChair. */
function loungeChair(x: number, z: number, y: number, back: 1 | -1, o: Buckets) {
  const f = -back;
  for (const sx of [-1, 1]) {
    for (const sz of [f, back]) o.wood.push(limb([x + sx * 0.33, y, z + sz * 0.3], [x + sx * 0.34, y + 0.3, z + sz * 0.31], 0.018, 0.024));
    o.wood.push(rb([x + sx * 0.36, y + 0.52, z], [0.055, 0.035, 0.74], 0.015, undefined, 2)); // arm
    o.wood.push(limb([x + sx * 0.36, y + 0.3, z + f * 0.28], [x + sx * 0.36, y + 0.51, z + f * 0.3], 0.016)); // arm post
    o.wood.push(limb([x + sx * 0.36, y + 0.3, z + back * 0.3], [x + sx * 0.36, y + 0.51, z + back * 0.3], 0.016));
  }
  o.wood.push(rb([x, y + 0.29, z], [0.72, 0.05, 0.66], 0.01, undefined, 2)); // seat frame
  o.leather.push(rb([x, y + 0.39, z + back * 0.02], [0.64, 0.15, 0.6], 0.06));
  o.leather.push(rb([x, y + 0.66, z + back * 0.27], [0.62, 0.48, 0.13], 0.055, [back * 0.22, 0, 0]));
}

/** A table lamp: ceramic base, glowing linen shade. */
function tableLamp(x: number, y: number, z: number, o: Buckets, scale = 1) {
  const s = scale;
  o.ceramic.push(lathe([[0, 0], [0.07 * s, 0], [0.1 * s, 0.05 * s], [0.11 * s, 0.14 * s], [0.07 * s, 0.26 * s], [0.03 * s, 0.3 * s], [0, 0.31 * s]], x, y, z, 24));
  o.brass.push(limb([x, y + 0.3 * s, z], [x, y + 0.42 * s, z], 0.008));
  o.glow.push(lathe([[0.15 * s, 0], [0.13 * s, 0.22 * s], [0, 0.22 * s], [0, 0.23 * s]], x, y + 0.36 * s, z, 28));
}

/** A potted plant: turned pot, soil, and a crown of leaves. */
function pottedPlant(x: number, y: number, z: number, o: Buckets, plants: PlantCrown[], s = 1, tone: "stone" | "ceramic" = "ceramic") {
  o[tone].push(lathe([[0, 0], [0.2 * s, 0], [0.26 * s, 0.08 * s], [0.3 * s, 0.5 * s], [0.32 * s, 0.56 * s], [0.29 * s, 0.56 * s], [0.27 * s, 0.5 * s], [0, 0.5 * s]], x, y, z, 28));
  o.metal.push(disc(x, y + 0.49 * s, z, 0.27 * s, 0.02));
  plants.push({ x, y: y + 1.05 * s, z, rx: 0.55 * s, ry: 0.7 * s, rz: 0.55 * s, cards: 26, card: 0.55 * s, tint: [1.35, 1.45, 1.05] });
  plants.push({ x: x + 0.12 * s, y: y + 1.55 * s, z: z - 0.08 * s, rx: 0.35 * s, ry: 0.45 * s, rz: 0.35 * s, cards: 12, card: 0.45 * s, tint: [1.3, 1.5, 1.0] });
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    o.wood.push(limb([x, y + 0.5 * s, z], [x + Math.cos(a) * 0.25 * s, y + (1.1 + i * 0.25) * s, z + Math.sin(a) * 0.25 * s], 0.012, 0.006, 6));
  }
}

/** A run of cabinet fronts with shadow gaps, handles, and a recessed plinth. */
function cabinetRun(x0: number, x1: number, y0: number, y1: number, zBack: number, zFront: number, o: Buckets, opts: { module?: number; drawers?: boolean; plinth?: boolean; handles?: "bar" | "none" } = {}) {
  const mod = opts.module ?? 0.6;
  const plinth = opts.plinth ?? true ? 0.1 : 0;
  o.wood.push(box([x0, x1, y0 + plinth, y1, zBack, zFront - 0.02])); // carcass
  if (plinth) o.metal.push(box([x0 + 0.02, x1 - 0.02, y0, y0 + plinth, zBack, zFront - 0.07]));
  const n = Math.max(1, Math.round((x1 - x0) / mod));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w + 0.003;
    const b = x0 + (i + 1) * w - 0.003;
    const rows = opts.drawers && i % 2 === 0 ? 3 : 1;
    const h = (y1 - y0 - plinth) / rows;
    for (let r = 0; r < rows; r++) {
      const ya = y0 + plinth + r * h + 0.003;
      const yb = y0 + plinth + (r + 1) * h - 0.003;
      o.wood.push(rbb([a, b, ya, yb, zFront - 0.022, zFront], 0.003, 1));
      if (opts.handles !== "none") {
        if (rows > 1) o.brass.push(rb([(a + b) / 2, yb - 0.05, zFront + 0.012], [Math.min(0.3, (b - a) * 0.6), 0.012, 0.018], 0.005, undefined, 1));
        else o.brass.push(rb([i % 2 ? a + 0.05 : b - 0.05, (ya + yb) / 2 + 0.15, zFront + 0.012], [0.012, 0.28, 0.018], 0.005, undefined, 1));
      }
    }
  }
}

/** A glass lantern on a deck: dark frame, glowing panes, cap. */
function lantern(x: number, y: number, z: number, o: Buckets, h = 0.42) {
  o.metal.push(rb([x, y + 0.02, z], [0.3, 0.04, 0.3], 0.01, undefined, 1));
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) o.metal.push(box([x + dx * 0.13 - 0.012, x + dx * 0.13 + 0.012, y + 0.04, y + h, z + dz * 0.13 - 0.012, z + dz * 0.13 + 0.012]));
  o.glow.push(box([x - 0.12, x + 0.12, y + 0.05, y + h - 0.02, z - 0.12, z + 0.12]));
  o.metal.push(lathe([[0.17, 0], [0.17, 0.02], [0.05, 0.08], [0.04, 0.1], [0, 0.1]], x, y + h, z, 4));
  o.metal.push(ring(x, y + h + 0.13, z, 0.035, 0.006));
  o.outline.push(box([x - 0.15, x + 0.15, y, y + h + 0.1, z - 0.15, z + 0.15]));
}

// ── The layout ─────────────────────────────────────────────────────────────────────────────────────

export function buildFurnishings(): Furnishings {
  const inn = empty();
  const ext = empty();
  const site = empty();
  const plants: PlantCrown[] = [];
  const F = 0.62; // ground-floor finished floor level
  const D = 0.5; // deck level

  // ── Living (west end) ──────────────────────────────────────────────────────────────────────────
  inn.rug.push(rbb([-18.6, -11.2, F, F + 0.018, -3.6, 2.6], 0.008, 1));
  inn.textile.push(tint(rbb([-18.35, -11.45, F + 0.018, F + 0.022, -3.35, 2.35], 0.004, 1), [0.62, 0.56, 0.48])); // inner field
  // L-shaped sofa: recessed plinth, upholstered base and frame, loose seat and back cushions.
  inn.wood.push(box([-18.2, -13.2, F, F + 0.09, -3.2, -2.4]), box([-18.2, -17.4, F, F + 0.09, -2.4, 1.2]));
  inn.fabric.push(rbb([-18.3, -13.1, F + 0.09, F + 0.3, -3.3, -2.3], 0.04), rbb([-18.3, -17.3, F + 0.09, F + 0.3, -2.3, 1.3], 0.04));
  inn.fabric.push(rbb([-18.3, -13.1, F + 0.09, F + 0.76, -3.3, -3.04], 0.05), rbb([-18.3, -18.04, F + 0.09, F + 0.76, -3.04, 1.3], 0.05));
  inn.fabric.push(rbb([-13.36, -13.1, F + 0.09, F + 0.62, -3.04, -2.3], 0.06)); // arm
  for (let i = 0; i < 3; i++) {
    const a = -18.04 + i * 1.563 + 0.012;
    inn.fabric.push(rbb([a, a + 1.54, F + 0.3, F + 0.48, -3.04, -2.3], 0.075));
    inn.fabric.push(rb([a + 0.77, F + 0.72, -2.93], [1.52, 0.46, 0.2], 0.08, [-0.14, 0, 0]));
  }
  inn.fabric.push(rbb([-18.04, -17.3, F + 0.3, F + 0.48, -2.3, 1.3], 0.075)); // chaise cushion
  for (const zc of [-1.4, 0.4]) inn.fabric.push(rb([-17.94, F + 0.72, zc], [0.2, 0.46, 1.76], 0.08, [0, 0, 0.14]));
  // Cushions and a throw.
  inn.textile.push(tint(rb([-17.2, F + 0.72, -2.78], [0.48, 0.46, 0.15], 0.07, [-0.3, 0.35, 0.05]), TEX.ochre));
  inn.textile.push(tint(rb([-16.6, F + 0.7, -2.8], [0.44, 0.42, 0.14], 0.07, [-0.28, -0.12, 0]), TEX.oat));
  inn.textile.push(tint(rb([-13.95, F + 0.72, -2.78], [0.46, 0.44, 0.15], 0.07, [-0.3, -0.3, -0.05]), TEX.sage));
  inn.textile.push(tint(rb([-17.75, F + 0.7, 0.6], [0.14, 0.44, 0.46], 0.07, [0, 0.2, 0.3]), TEX.rust));
  inn.textile.push(tint(rbb([-13.42, -13.04, F + 0.62, F + 0.66, -3.0, -2.35], 0.015, 2), TEX.charcoal)); // throw over the arm
  inn.textile.push(tint(rbb([-13.07, -13.03, F + 0.3, F + 0.66, -2.95, -2.4], 0.012, 2), TEX.charcoal));

  // Lounge chairs facing the sofa.
  loungeChair(-15.6, 1.75, F, 1, inn);
  loungeChair(-13.9, 1.75, F, 1, inn);
  // Coffee table: stone top on two slab legs, with a tray, books and a bowl.
  inn.stone.push(rb([-15.15, F + 0.36, -0.55], [2.3, 0.06, 1.3], 0.025));
  for (const dx of [-0.85, 0.85]) inn.stone.push(rb([-15.15 + dx, F + 0.165, -0.55], [0.1, 0.33, 1.0], 0.02));
  inn.wood.push(rb([-15.65, F + 0.4, -0.5], [0.6, 0.025, 0.4], 0.01, [0, 0.15, 0], 2));
  inn.books.push(
    tint(rb([-14.55, F + 0.405, -0.7], [0.36, 0.03, 0.27], 0.004, [0, 0.12, 0], 1), [0.84, 0.8, 0.72]),
    tint(rb([-14.55, F + 0.435, -0.7], [0.32, 0.028, 0.24], 0.004, [0, -0.1, 0], 1), [0.2, 0.26, 0.34]),
    tint(rb([-14.55, F + 0.462, -0.7], [0.3, 0.024, 0.22], 0.004, [0, 0.3, 0], 1), [0.6, 0.24, 0.18]),
  );
  inn.ceramic.push(lathe([[0, 0], [0.06, 0], [0.13, 0.05], [0.16, 0.1], [0.15, 0.1], [0.11, 0.06], [0, 0.05]], -14.4, F + 0.39, -0.25));
  inn.ceramic.push(lathe([[0, 0], [0.04, 0], [0.06, 0.08], [0.03, 0.2], [0.035, 0.24], [0, 0.24]], -15.75, F + 0.41, -0.55, 20));
  inn.glow.push(disc(-15.55, F + 0.41, -0.42, 0.025, 0.06, 12)); // a candle on the tray
  // Arc floor lamp over the sofa.
  inn.stone.push(lathe([[0, 0], [0.2, 0], [0.2, 0.04], [0.16, 0.07], [0, 0.07]], -18.9, F, -3.9));
  inn.brass.push(...curve([-18.9, F + 0.07, -3.9], [-18.8, F + 2.6, -3.6], [-16.4, F + 1.95, -1.9], 0.013, 14));
  inn.brass.push(lathe([[0.02, 0.12], [0.12, 0.1], [0.2, 0.04], [0.23, -0.02], [0.225, -0.025]], -16.4, F + 1.9, -1.9, 28));
  inn.glow.push(disc(-16.4, F + 1.86, -1.9, 0.2, 0.012));
  // Side table with a lamp at the sofa's end.
  inn.wood.push(lathe([[0, 0], [0.16, 0], [0.16, 0.02], [0.05, 0.05], [0.05, 0.46], [0.24, 0.47], [0.24, 0.5], [0, 0.5]], -12.35, F, -3.15));
  tableLamp(-12.35, F + 0.5, -3.15, inn);
  // Credenza on the back wall, with ceramics, and art above it.
  cabinetRun(-18.6, -14.4, F, F + 0.62, -6.35, -5.92, inn, { module: 1.05, plinth: false, handles: "none" });
  for (const dx of [-0.8, 0.8]) inn.metal.push(box([-16.5 + dx * 2 - 0.02, -16.5 + dx * 2 + 0.02, F, F + 0.02, -6.2, -6.0]));
  inn.ceramic.push(lathe([[0, 0], [0.09, 0], [0.14, 0.12], [0.11, 0.3], [0.05, 0.38], [0.06, 0.42], [0, 0.42]], -17.9, F + 0.62, -6.15));
  inn.ceramic.push(lathe([[0, 0], [0.06, 0], [0.08, 0.1], [0.04, 0.22], [0, 0.22]], -17.55, F + 0.62, -6.1, 20));
  inn.ceramic.push(ball(-15.2, F + 0.72, -6.12, 0.1));
  inn.books.push(tint(rbb([-16.3, -15.9, F + 0.62, F + 0.66, -6.25, -6.0], 0.004, 1), [0.18, 0.2, 0.24]));
  inn.wood.push(rbb([-17.9, -15.1, F + 1.05, F + 2.35, -6.39, -6.35], 0.004, 1)); // frame
  inn.textile.push(tint(box([-17.8, -15.2, F + 1.15, F + 2.25, -6.35, -6.345]), [0.78, 0.72, 0.62])); // canvas
  inn.textile.push(tint(box([-17.3, -16.1, F + 1.4, F + 1.95, -6.345, -6.34]), TEX.rust), tint(box([-16.3, -15.6, F + 1.3, F + 1.75, -6.345, -6.34]), TEX.ink));
  pottedPlant(-19.2, F, 3.9, inn, plants, 1.15);

  // ── Dining ─────────────────────────────────────────────────────────────────────────────────────
  inn.wood.push(rb([-4.0, F + 0.745, -2.25], [6.2, 0.05, 1.5], 0.012, undefined, 2)); // top
  for (const x of [-6.35, -1.65]) {
    inn.wood.push(rb([x, F + 0.03, -2.25], [0.14, 0.06, 1.12], 0.015, undefined, 2)); // foot
    inn.wood.push(rb([x, F + 0.37, -2.25], [0.11, 0.64, 0.14], 0.012, undefined, 2)); // post
    inn.wood.push(rb([x, F + 0.7, -2.25], [0.11, 0.05, 1.22], 0.012, undefined, 2)); // bearer
  }
  inn.wood.push(rb([-4.0, F + 0.36, -2.25], [4.6, 0.06, 0.06], 0.01, undefined, 2)); // stretcher
  for (const x of [-6.3, -4.8, -3.2, -1.7]) {
    diningChair(x, -3.55, F, -1, inn);
    diningChair(x, -0.95, F, 1, inn);
    // Place settings: plate, napkin, glass.
    for (const [zp, s] of [[-2.8, -1], [-1.7, 1]] as const) {
      inn.ceramic.push(lathe([[0, 0], [0.1, 0], [0.13, 0.01], [0.135, 0.016], [0.1, 0.008], [0, 0.008]], x, F + 0.77, zp));
      inn.textile.push(tint(rb([x + 0.2, F + 0.775, zp], [0.1, 0.012, 0.2], 0.004, undefined, 1), TEX.oat));
      inn.ceramic.push(lathe([[0, 0], [0.03, 0], [0.012, 0.01], [0.006, 0.08], [0.035, 0.1], [0.04, 0.17], [0.036, 0.17], [0.032, 0.11], [0, 0.1]], x - 0.18, F + 0.77, zp - s * 0.12, 16));
    }
  }
  // Centrepiece: a long tray, candles, a bowl.
  inn.wood.push(rb([-4.0, F + 0.78, -2.25], [1.8, 0.03, 0.26], 0.01, undefined, 2));
  for (const [dx, h] of [[-0.6, 0.28], [-0.35, 0.2], [0.55, 0.24]] as const) {
    inn.brass.push(lathe([[0, 0], [0.04, 0], [0.02, 0.03], [0.015, 0.06], [0.03, 0.07], [0, 0.07]], -4.0 + dx, F + 0.795, -2.25, 16));
    inn.ceramic.push(disc(-4.0 + dx, F + 0.865, -2.25, 0.013, h - 0.02, 10));
    inn.glow.push(ball(-4.0 + dx, F + 0.865 + h - 0.005, -2.25, 0.014));
  }
  inn.ceramic.push(lathe([[0, 0], [0.08, 0], [0.18, 0.06], [0.22, 0.12], [0.21, 0.12], [0.15, 0.07], [0, 0.06]], -3.9, F + 0.795, -2.25));
  for (let i = 0; i < 6; i++) inn.textile.push(tint(ball(-3.95 + Math.cos(i * 1.3) * 0.08, F + 0.9 + (i % 2) * 0.03, -2.25 + Math.sin(i * 1.3) * 0.08, 0.045), i % 3 ? TEX.ochre : TEX.rust));

  // ── Kitchen ────────────────────────────────────────────────────────────────────────────────────
  cabinetRun(1.0, 8.8, F, F + 0.88, -6.35, -5.7, inn, { drawers: true });
  inn.stone.push(rbb([0.95, 8.85, F + 0.88, F + 0.93, -6.38, -5.62], 0.008, 2)); // worktop
  inn.ceramic.push(box([1.0, 8.8, F + 0.93, F + 1.5, -6.39, -6.36])); // splashback
  inn.metal.push(rbb([2.2, 3.0, F + 0.93, F + 0.934, -6.2, -5.78], 0.004, 1)); // sink
  inn.brass.push(limb([2.6, F + 0.93, -6.25], [2.6, F + 1.26, -6.25], 0.014));
  inn.brass.push(...curve([2.6, F + 1.26, -6.25], [2.6, F + 1.38, -6.05], [2.6, F + 1.18, -5.92], 0.012, 6));
  inn.metal.push(rbb([6.3, 7.1, F + 0.93, F + 0.936, -6.25, -5.75], 0.01, 1)); // hob
  // Upper cabinets with an open shelf in the middle: jars, bowls, a plant.
  cabinetRun(1.0, 3.8, F + 1.55, F + 2.6, -6.38, -6.02, inn, { plinth: false });
  cabinetRun(5.4, 8.8, F + 1.55, F + 2.6, -6.38, -6.02, inn, { plinth: false });
  for (const y of [F + 1.6, F + 2.05]) inn.wood.push(box([3.85, 5.35, y, y + 0.035, -6.38, -6.08]));
  for (let i = 0; i < 5; i++) {
    const x = 4.0 + i * 0.28;
    const h = 0.14 + hash(i + 4) * 0.12;
    inn.ceramic.push(lathe([[0, 0], [0.06, 0], [0.065, h], [0.045, h + 0.02], [0, h + 0.02]], x, F + 1.635, -6.22, 18));
  }
  for (const x of [4.1, 4.6]) inn.ceramic.push(lathe([[0, 0], [0.05, 0], [0.12, 0.05], [0.13, 0.08], [0, 0.07]], x, F + 2.085, -6.22, 20));
  plants.push({ x: 5.05, y: F + 2.3, z: -6.22, rx: 0.22, ry: 0.2, rz: 0.15, cards: 8, card: 0.28, tint: [1.3, 1.5, 1.0] });
  inn.glow.push(box([1.05, 8.75, F + 1.5, F + 1.53, -6.1, -6.05])); // under-cabinet strip
  // Tall column with an oven.
  cabinetRun(8.9, 9.9, F, F + 2.6, -6.38, -5.6, inn, { module: 0.5 });
  inn.metal.push(rbb([8.95, 9.85, F + 0.95, F + 1.55, -5.6, -5.585], 0.01, 1));
  inn.brass.push(rb([9.4, F + 1.5, -5.57], [0.6, 0.015, 0.02], 0.006, undefined, 1));
  // Island: fluted front, stone top with waterfall ends, stools on the room side.
  inn.wood.push(box([2.45, 7.15, F, F + 0.88, -3.05, -2.15]));
  for (let x = 2.5; x < 7.1; x += 0.06) inn.wood.push(limb([x, F + 0.02, -2.13], [x, F + 0.86, -2.13], 0.022, 0.022, 6));
  inn.stone.push(rbb([2.3, 7.3, F + 0.88, F + 0.94, -3.2, -2.0], 0.008, 2));
  for (const x of [2.3, 7.24]) inn.stone.push(rbb([x, x + 0.06, F, F + 0.94, -3.2, -2.0], 0.006, 2));
  inn.ceramic.push(lathe([[0, 0], [0.1, 0], [0.2, 0.07], [0.24, 0.14], [0.23, 0.14], [0.17, 0.08], [0, 0.07]], 3.3, F + 0.94, -2.6));
  for (let i = 0; i < 5; i++) inn.textile.push(tint(ball(3.3 + Math.cos(i * 1.9) * 0.1, F + 1.04 + (i % 2) * 0.04, -2.6 + Math.sin(i * 1.9) * 0.1, 0.05), i % 2 ? TEX.sage : TEX.ochre));
  inn.wood.push(rb([4.6, F + 0.955, -2.75], [0.5, 0.025, 0.32], 0.01, [0, -0.2, 0], 2)); // board
  inn.ceramic.push(lathe([[0, 0], [0.07, 0], [0.075, 0.2], [0.03, 0.26], [0.025, 0.34], [0, 0.34]], 6.4, F + 0.94, -2.7, 18));
  plants.push({ x: 6.4, y: F + 1.4, z: -2.7, rx: 0.2, ry: 0.22, rz: 0.2, cards: 9, card: 0.3, tint: [1.2, 1.45, 1.0] });
  for (const x of [3.1, 4.8, 6.5]) {
    inn.leather.push(lathe([[0, 0], [0.19, 0], [0.2, 0.03], [0.17, 0.06], [0, 0.065]], x, F + 0.68, -1.45, 24));
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      inn.metal.push(limb([x + Math.cos(a) * 0.2, F, -1.45 + Math.sin(a) * 0.2], [x + Math.cos(a) * 0.12, F + 0.68, -1.45 + Math.sin(a) * 0.12], 0.012, 0.012, 6));
    }
    inn.brass.push(ring(x, F + 0.26, -1.45, 0.175, 0.009));
  }

  // ── Library / study (east end) ─────────────────────────────────────────────────────────────────
  for (const y of [F, F + 0.62, F + 1.24, F + 1.86, F + 2.48, F + 3.1]) inn.wood.push(box([10.3, 13.7, y, y + 0.04, -6.35, -5.95]));
  for (const x of [10.3, 12.0, 13.66]) inn.wood.push(box([x - 0.02, x + 0.02, F, F + 3.14, -6.35, -5.95]));
  inn.wood.push(box([10.3, 13.7, F, F + 3.14, -6.38, -6.35])); // back
  for (const [i, y] of [F + 0.04, F + 0.66, F + 1.28, F + 1.9, F + 2.52].entries()) {
    inn.books.push(...shelfOfBooks(10.35, 11.95, y, -6.3, -6.02, i * 3 + 1), ...shelfOfBooks(12.05, 13.62, y, -6.3, -6.02, i * 3 + 2));
  }
  inn.ceramic.push(lathe([[0, 0], [0.08, 0], [0.12, 0.1], [0.08, 0.26], [0.04, 0.3], [0, 0.3]], 10.7, F + 3.14, -6.15), ball(12.6, F + 3.24, -6.15, 0.1));
  inn.ceramic.push(lathe([[0, 0], [0.06, 0], [0.07, 0.18], [0, 0.18]], 13.3, F + 3.14, -6.15, 18));
  // Desk with rolled drawings and a task lamp.
  inn.wood.push(rbb([10.8, 13.2, F + 0.72, F + 0.76, -3.6, -2.7], 0.01, 2));
  for (const x of [10.9, 13.1]) inn.wood.push(rbb([x - 0.03, x + 0.03, F, F + 0.72, -3.55, -2.75], 0.008, 2));
  for (let i = 0; i < 3; i++) inn.textile.push(tint(limb([11.1, F + 0.79 + i * 0.012, -3.45 + i * 0.07], [11.9, F + 0.79 + i * 0.012, -3.4 + i * 0.07], 0.03, 0.03, 12), i === 1 ? [0.85, 0.83, 0.78] : TEX.white));
  inn.metal.push(disc(12.8, F + 0.76, -3.35, 0.08, 0.02));
  inn.brass.push(limb([12.8, F + 0.78, -3.35], [12.72, F + 1.18, -3.3], 0.01), limb([12.72, F + 1.18, -3.3], [12.4, F + 1.28, -3.1], 0.01));
  inn.brass.push(lathe([[0.02, 0.06], [0.07, 0.03], [0.09, -0.02], [0.085, -0.025]], 12.4, F + 1.22, -3.1, 20));
  inn.glow.push(disc(12.4, F + 1.19, -3.1, 0.075, 0.008));
  diningChair(12.0, -2.2, F, 1, inn, "leather");
  loungeChair(13.25, -4.7, F, 1, inn);
  inn.leather.push(rb([13.25, F + 0.22, -3.95], [0.55, 0.14, 0.42], 0.05)); // footstool
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) inn.wood.push(limb([13.25 + dx * 0.22, F, -3.95 + dz * 0.16], [13.25 + dx * 0.22, F + 0.15, -3.95 + dz * 0.16], 0.014));

  // ── Bedroom in the upper lantern (floor 4.67; glazing on the pool side) ─────────────────────────
  const U = 4.67;
  inn.rug.push(rbb([-9.6, -2.4, U, U + 0.018, 13.6, 15.8], 0.01, 1));
  inn.wood.push(box([-8.7, -3.3, U, U + 0.1, 12.5, 14.8])); // recessed plinth
  inn.wood.push(rbb([-8.9, -3.1, U + 0.1, U + 0.32, 12.3, 15.0], 0.02, 2)); // frame
  inn.fabric.push(rbb([-8.82, -3.18, U + 0.32, U + 0.56, 12.38, 14.92], 0.08)); // mattress
  inn.textile.push(tint(rbb([-8.9, -3.1, U + 0.5, U + 0.6, 13.3, 14.98], 0.05), TEX.white)); // duvet
  inn.textile.push(tint(rbb([-8.92, -3.08, U + 0.6, U + 0.63, 14.2, 14.9], 0.02, 2), TEX.rust)); // folded throw
  inn.textile.push(tint(rbb([-8.93, -8.9, U + 0.3, U + 0.62, 14.2, 14.9], 0.01, 1), TEX.rust), tint(rbb([-3.1, -3.07, U + 0.3, U + 0.62, 14.2, 14.9], 0.01, 1), TEX.rust));
  for (const x of [-7.3, -4.7]) {
    inn.textile.push(tint(rb([x, U + 0.66, 12.7], [0.9, 0.16, 0.5], 0.08), TEX.white));
    inn.textile.push(tint(rb([x, U + 0.86, 12.52], [0.72, 0.5, 0.14], 0.07, [0.28, 0, 0]), TEX.oat));
  }
  inn.textile.push(tint(rb([-6.0, U + 0.72, 12.85], [0.55, 0.3, 0.14], 0.06, [0.35, 0, 0]), TEX.ochre));
  // Channel-tufted headboard.
  inn.wood.push(box([-9.0, -3.0, U, U + 1.35, 12.08, 12.2]));
  for (let i = 0; i < 8; i++) inn.fabric.push(rbb([-8.95 + i * 0.74, -8.95 + (i + 1) * 0.74 - 0.01, U + 0.35, U + 1.3, 12.2, 12.33], 0.05));
  for (const x of [-9.65, -2.35]) {
    inn.wood.push(rbb([x - 0.28, x + 0.28, U + 0.12, U + 0.52, 12.25, 12.78], 0.015, 2));
    inn.wood.push(box([x - 0.27, x + 0.27, U + 0.315, U + 0.325, 12.78, 12.785])); // drawer line
    inn.brass.push(rb([x, U + 0.41, 12.795], [0.14, 0.012, 0.018], 0.005, undefined, 1));
    for (const dx of [-0.24, 0.24]) inn.metal.push(limb([x + dx, U, 12.5], [x + dx, U + 0.12, 12.5], 0.01));
    tableLamp(x, U + 0.52, 12.5, inn, 1.1);
  }
  // Bench at the foot of the bed.
  inn.wood.push(rbb([-7.6, -4.4, U + 0.38, U + 0.42, 15.15, 15.55], 0.01, 2));
  for (const x of [-7.5, -4.5]) inn.wood.push(rbb([x - 0.03, x + 0.03, U, U + 0.38, 15.18, 15.52], 0.008, 2));
  inn.leather.push(rbb([-7.55, -4.45, U + 0.42, U + 0.5, 15.17, 15.53], 0.035));
  pottedPlant(-2.7, U, 15.4, inn, plants, 0.95);

  // ── Deck: lounge under the west overhang ───────────────────────────────────────────────────────
  // Teak-framed outdoor sofa (long run + return), deep cushions, a slatted coffee table.
  ext.wood.push(rbb([-25.65, -21.35, D + 0.08, D + 0.2, 5.45, 6.45], 0.015, 2), rbb([-26.45, -25.55, D + 0.08, D + 0.2, 5.45, 7.65], 0.015, 2));
  for (const [x, z] of [[-25.55, 5.52], [-21.45, 5.52], [-21.45, 6.38], [-26.38, 7.58], [-25.62, 7.58], [-26.38, 5.52]] as const) ext.wood.push(rbb([x - 0.04, x + 0.04, D, D + 0.2, z - 0.04, z + 0.04], 0.01, 1));
  ext.wood.push(rbb([-25.65, -21.35, D + 0.2, D + 0.72, 5.45, 5.55], 0.015, 2), rbb([-26.45, -26.35, D + 0.2, D + 0.72, 5.55, 7.65], 0.015, 2));
  for (let i = 0; i < 3; i++) {
    const a = -25.55 + i * 1.4 + 0.01;
    ext.fabric.push(rbb([a, a + 1.38, D + 0.2, D + 0.4, 5.56, 6.42], 0.08));
    ext.fabric.push(rb([a + 0.69, D + 0.6, 5.68], [1.36, 0.46, 0.18], 0.08, [-0.12, 0, 0]));
  }
  ext.fabric.push(rbb([-26.34, -25.56, D + 0.2, D + 0.4, 5.56, 7.62], 0.08));
  ext.fabric.push(rb([-26.22, D + 0.6, 6.6], [0.18, 0.46, 1.9], 0.08, [0, 0, 0.12]));
  ext.accent.push(rb([-24.5, D + 0.6, 5.84], [0.46, 0.44, 0.15], 0.07, [-0.3, 0.3, 0]), rb([-22.2, D + 0.6, 5.84], [0.44, 0.42, 0.15], 0.07, [-0.28, -0.25, 0]));
  ext.accent.push(rb([-25.95, D + 0.58, 7.3], [0.15, 0.42, 0.44], 0.07, [0, 0.15, 0.3]));
  ext.wood.push(rbb([-24.45, -22.55, D + 0.3, D + 0.34, 6.78, 7.62], 0.01, 1));
  for (let i = 0; i < 8; i++) ext.wood.push(box([-24.4 + i * 0.235, -24.4 + i * 0.235 + 0.2, D + 0.34, D + 0.36, 6.82, 7.58]));
  for (const x of [-24.35, -22.65]) ext.wood.push(rbb([x - 0.04, x + 0.04, D, D + 0.3, 6.82, 7.58], 0.008, 1));
  ext.ceramic.push(lathe([[0, 0], [0.07, 0], [0.16, 0.06], [0.19, 0.12], [0.18, 0.12], [0.12, 0.07], [0, 0.06]], -23.1, D + 0.36, 7.2));
  lantern(-23.9, D + 0.36, 7.0, ext, 0.24);
  ext.outline.push(box([-25.65, -21.35, D, D + 0.72, 5.45, 6.45]), box([-26.45, -25.55, D, D + 0.72, 5.45, 7.65]), box([-24.45, -22.55, D, D + 0.36, 6.78, 7.62]));
  // Fire bowl: a turned concrete bowl on a foot, a bed of embers, flames.
  ext.stone.push(lathe([[0, 0], [0.34, 0], [0.34, 0.05], [0.22, 0.1], [0.24, 0.16], [0.58, 0.34], [0.72, 0.42], [0.7, 0.44], [0.56, 0.38], [0, 0.34]], -20.6, D, 7.2, 36));
  ext.fire.push(disc(-20.6, D + 0.35, 7.2, 0.5, 0.02, 28));
  // Flames: many small tongues of different heights, leaning, thickest where the logs cross.
  for (let i = 0; i < 13; i++) {
    const a = i * 2.39;
    const rr = Math.sqrt(hash(i * 1.7)) * 0.38;
    const h = 0.12 + hash(i * 3.3) * 0.3 * (1 - rr * 1.4);
    const w = 0.04 + hash(i * 5.1) * 0.05;
    const g = lathe([[0, 0], [w, h * 0.12], [w * 0.8, h * 0.45], [w * 0.25, h * 0.85], [0, h]], 0, 0, 0, 8);
    g.rotateZ((hash(i * 7.7) - 0.5) * 0.35);
    g.rotateX((hash(i * 9.1) - 0.5) * 0.35);
    g.translate(-20.6 + Math.cos(a) * rr, D + 0.37, 7.2 + Math.sin(a) * rr);
    ext.fire.push(g);
  }
  for (const a of [0.3, 1.9, 3.8]) ext.metal.push(limb([-20.6 + Math.cos(a) * 0.35, D + 0.38, 7.2 + Math.sin(a) * 0.35], [-20.6 - Math.cos(a) * 0.2, D + 0.42, 7.2 - Math.sin(a) * 0.2], 0.045, 0.04, 8));
  ext.outline.push(new CylinderGeometry(0.72, 0.34, 0.44, 12).translate(-20.6, D + 0.22, 7.2));

  // ── Deck: two loungers facing the pool, in front of the stone core ──────────────────────────────
  for (const x of [15.6, 17.8]) {
    for (const sx of [-1, 1]) ext.wood.push(rbb([x + sx * 0.33 - 0.03, x + sx * 0.33 + 0.03, D + 0.2, D + 0.3, 5.85, 7.65], 0.01, 1)); // rails
    for (let i = 0; i < 11; i++) ext.wood.push(box([x - 0.33, x + 0.33, D + 0.28, D + 0.31, 6.4 + i * 0.11, 6.4 + i * 0.11 + 0.08])); // seat slats
    for (let i = 0; i < 6; i++) ext.wood.push(rb([x, D + 0.36 + i * 0.085, 6.3 - i * 0.07], [0.62, 0.025, 0.07], 0.008, [0.9, 0, 0], 1)); // back slats
    for (const [sx, z] of [[-1, 7.55], [1, 7.55]] as const) ext.wood.push(rbb([x + sx * 0.33 - 0.035, x + sx * 0.33 + 0.035, D, D + 0.24, z - 0.04, z + 0.04], 0.01, 1));
    for (const sx of [-1, 1]) {
      const w = new CylinderGeometry(0.09, 0.09, 0.04, 20);
      w.rotateZ(Math.PI / 2);
      w.translate(x + sx * 0.37, D + 0.09, 5.95);
      ext.metal.push(w);
    }
    ext.fabric.push(rbb([x - 0.31, x + 0.31, D + 0.31, D + 0.38, 6.4, 7.62], 0.03));
    ext.fabric.push(rb([x, D + 0.66, 6.12], [0.6, 0.64, 0.06], 0.028, [0.55, 0, 0]));
    ext.accent.push(rbb([x - 0.28, x + 0.28, D + 0.38, D + 0.44, 7.2, 7.55], 0.02, 2)); // folded towel
    ext.outline.push(box([x - 0.36, x + 0.36, D, D + 0.4, 6.35, 7.65]), new BoxGeometry(0.66, 0.62, 0.06).rotateX(0.55).translate(x, D + 0.66, 6.1));
  }
  ext.wood.push(rbb([16.45, 16.95, D + 0.42, D + 0.46, 6.2, 6.7], 0.01, 1));
  for (let i = 0; i < 4; i++) ext.wood.push(box([16.47 + i * 0.12, 16.47 + i * 0.12 + 0.08, D, D + 0.42, 6.22, 6.68]));
  lantern(16.7, D + 0.46, 6.45, ext, 0.2);

  // ── Deck: dining under an umbrella at the east end ──────────────────────────────────────────────
  for (let i = 0; i < 12; i++) ext.wood.push(rbb([21.7, 24.9, D + 0.73, D + 0.77, -1.5 + i * 0.234, -1.5 + i * 0.234 + 0.2], 0.006, 1));
  ext.wood.push(rbb([21.8, 24.8, D + 0.66, D + 0.73, -1.4, 1.2], 0.01, 1)); // apron
  for (const [x, z] of [[21.85, -1.35], [24.75, -1.35], [21.85, 1.15], [24.75, 1.15]] as const) ext.wood.push(rbb([x - 0.04, x + 0.04, D, D + 0.73, z - 0.04, z + 0.04], 0.01, 1));
  for (const z of [-0.8, 0.6]) {
    for (const [x, back] of [[21.2, -1], [25.4, 1]] as const) {
      // Outdoor armchair: slatted seat and back, rope-like cushion.
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ext.wood.push(rbb([x + dx * 0.25 - 0.025, x + dx * 0.25 + 0.025, D, D + 0.42, z + dz * 0.22 - 0.025, z + dz * 0.22 + 0.025], 0.008, 1));
      for (let i = 0; i < 5; i++) ext.wood.push(box([x - 0.26 + i * 0.105, x - 0.26 + i * 0.105 + 0.085, D + 0.4, D + 0.43, z - 0.24, z + 0.24]));
      for (const dz of [-1, 1]) ext.wood.push(rbb([x - 0.28, x + 0.28, D + 0.62, D + 0.65, z + dz * 0.25 - 0.03, z + dz * 0.25 + 0.03], 0.01, 1));
      for (let i = 0; i < 4; i++) ext.wood.push(rb([x + back * (0.27 + i * 0.012), D + 0.52 + i * 0.1, z], [0.03, 0.07, 0.48], 0.006, [0, 0, -back * 0.2], 1));
      ext.fabric.push(rb([x, D + 0.47, z], [0.46, 0.06, 0.44], 0.025));
      ext.outline.push(box([x - 0.28, x + 0.28, D, D + 0.9, z - 0.28, z + 0.28]));
    }
  }
  // Umbrella: pole, octagonal canopy with ribs, weighted base.
  ext.stone.push(rbb([23.0, 23.6, D, D + 0.1, -0.4, 0.2], 0.02, 2));
  ext.metal.push(limb([23.3, D + 0.1, -0.1], [23.3, D + 2.95, -0.1], 0.025));
  ext.fabric.push(lathe([[0.06, 0.12], [0.9, 0.02], [1.7, -0.2], [1.95, -0.3], [1.96, -0.36], [1.9, -0.34]], 23.3, D + 2.78, -0.1, 8));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    ext.metal.push(limb([23.3, D + 2.88, -0.1], [23.3 + Math.cos(a) * 1.9, D + 2.46, -0.1 + Math.sin(a) * 1.9], 0.008, 0.008, 5));
    ext.metal.push(limb([23.3, D + 2.2, -0.1], [23.3 + Math.cos(a) * 0.9, D + 2.8, -0.1 + Math.sin(a) * 0.9], 0.006, 0.006, 5));
  }
  ext.metal.push(lathe([[0, 0], [0.05, 0], [0.03, 0.08], [0, 0.1]], 23.3, D + 2.9, -0.1, 12));
  ext.outline.push(box([21.7, 24.9, D + 0.7, D + 0.77, -1.5, 1.3]), new CylinderGeometry(0.1, 1.95, 0.4, 8).translate(23.3, D + 2.7, -0.1));

  // ── Deck: planters, lanterns ────────────────────────────────────────────────────────────────────
  for (const [x, z] of [
    [-26.1, -10.3],
    [25.1, -10.3],
    [25.1, 7.1],
    [-12.5, 7.3],
  ] as const) {
    ext.stone.push(rb([x, D + 0.36, z], [1.2, 0.72, 1.2], 0.035));
    ext.stone.push(rbb([x - 0.64, x + 0.64, D + 0.7, D + 0.76, z - 0.64, z + 0.64], 0.02, 2)); // coping
    ext.metal.push(box([x - 0.54, x + 0.54, D + 0.74, D + 0.765, z - 0.54, z + 0.54])); // soil
    plants.push({ x, y: D + 1.45, z, rx: 0.75, ry: 0.72, rz: 0.75, cards: 34, card: 0.62, tint: [1.15, 1.3, 0.95] });
    plants.push({ x: x + 0.35, y: D + 1.0, z: z + 0.4, rx: 0.45, ry: 0.3, rz: 0.4, cards: 14, card: 0.45, tint: [1.3, 1.45, 1.0] });
    plants.push({ x: x - 0.2, y: D + 2.05, z: z - 0.15, rx: 0.4, ry: 0.4, rz: 0.4, cards: 12, card: 0.5, tint: [1.05, 1.25, 0.9] });
    ext.outline.push(box([x - 0.64, x + 0.64, D, D + 0.76, z - 0.64, z + 0.64]));
  }
  for (const [x, z] of [
    [-19.5, 7.6],
    [-9.5, 7.6],
    [0.5, 7.6],
    [13.2, 7.6],
  ] as const) lantern(x, D, z, ext);

  // ── Garden: bollard-lit path from the west, pool ladder, grasses ────────────────────────────────
  for (let i = 0; i < 6; i++) {
    const x = -30 - i * 3.2;
    site.stone.push(rb([x, 0.02, 1.9], [1.4, 0.08, 1.4], 0.03));
    const bz = i % 2 ? 0.4 : 3.4;
    site.metal.push(lathe([[0, 0], [0.11, 0], [0.1, 0.02], [0.09, 0.62], [0.1, 0.63], [0.1, 0.78], [0.06, 0.8], [0, 0.8]], x, 0, bz, 20));
    site.glow.push(disc(x, 0.64, bz, 0.093, 0.1, 20));
  }
  site.glow.push(box([-33.4, 39.4, 0.36, 0.38, 8.0, 8.03])); // pool edge light strip
  for (const x of [-6.35, -5.75]) {
    site.metal.push(...curve([x, 0.5, 7.4], [x, 1.45, 7.55], [x, 0.9, 8.25], 0.022, 10));
    site.metal.push(limb([x, 0.9, 8.25], [x, -0.6, 8.3], 0.022));
  }
  for (const y of [-0.1, -0.4]) site.metal.push(rbb([-6.37, -5.73, y, y + 0.03, 8.15, 8.32], 0.01, 1));
  // Ornamental grasses along both long sides of the pool.
  for (let i = 0; i < 9; i++) {
    const z = 11 + i * 4.2 + Math.sin(i * 1.7) * 0.8;
    plants.push({ x: -35.8 + Math.sin(i * 2.1) * 0.4, y: 0.45, z, rx: 0.8, ry: 0.5, rz: 1.2, cards: 12, card: 0.7, tint: [1.4, 1.35, 0.95] });
    plants.push({ x: 41.8 + Math.sin(i * 1.3) * 0.4, y: 0.45, z: z + 1.5, rx: 0.8, ry: 0.5, rz: 1.2, cards: 12, card: 0.7, tint: [1.4, 1.35, 0.95] });
  }
  for (const [x, z] of [
    [-36.5, 14],
    [-37.2, 30],
    [42.5, 18],
    [43, 36],
  ] as const) {
    plants.push({ x, y: 0.5, z, rx: 1.1, ry: 0.55, rz: 1.1, cards: 16, card: 0.8, tint: [1.2, 1.3, 0.95] });
  }

  const pendants = [
    { x: -5.6, y: F + 1.95, z: -2.25 },
    { x: -4.0, y: F + 1.95, z: -2.25 },
    { x: -2.4, y: F + 1.95, z: -2.25 },
    { x: 3.8, y: F + 2.05, z: -2.6 },
    { x: 5.8, y: F + 2.05, z: -2.6 },
  ];
  for (const p of pendants) {
    inn.metal.push(limb([p.x, p.y + 0.2, p.z], [p.x, 3.95, p.z], 0.004, 0.004, 4));
    inn.brass.push(lathe([[0, 0], [0.05, 0], [0.04, 0.03], [0.02, 0.05], [0, 0.05]], p.x, p.y + 0.17, p.z, 16)); // cap
    inn.brass.push(disc(p.x, 3.93, p.z, 0.06, 0.02, 16)); // ceiling rose
  }

  return { interior: inn, exterior: ext, site, plants, pendants };
}

/** Merge a bucket list (null when empty — nothing to draw). */
export function mergeBucket(list: BufferGeometry[]): BufferGeometry | null {
  if (list.length === 0) return null;
  const hasColor = list.every((g) => g.getAttribute("color"));
  const norm = list.map((g) => {
    g.deleteAttribute("uv");
    if (!hasColor) g.deleteAttribute("color");
    return g.index ? g.toNonIndexed() : g;
  });
  return mergeGeometries(norm) as BufferGeometry;
}
