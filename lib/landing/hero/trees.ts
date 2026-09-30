// Trees and shrubs for the hero's finished world. Each tree is built the way one grows: a flared
// trunk, scaffold limbs forking into smaller branches, and leaf masses at the branch tips — so the
// crown has structure, gaps and an irregular silhouette instead of reading as a ball on a stick.
// Leaves are foliage cards (drawn instanced in ./pavilion.ts); bark is merged geometry.
import { BufferGeometry, CylinderGeometry, Quaternion, Vector3 } from "three";
import type { PlantCrown } from "./furniture";

export type Species = "broadleaf" | "columnar" | "birch";

export interface TreeParts {
  /** Dark bark (broadleaf, cypress). */
  bark: BufferGeometry[];
  /** Pale bark (birch). */
  pale: BufferGeometry[];
  /** Leaf masses, each drawn as a cloud of cards. */
  crowns: PlantCrown[];
}

/** Small deterministic PRNG, so the grove is the same on every load and in every still. */
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UP = new Vector3(0, 1, 0);
function limb(a: Vector3, b: Vector3, r0: number, r1: number, seg = 7): BufferGeometry {
  const d = b.clone().sub(a);
  const g = new CylinderGeometry(r1, r0, d.length(), seg, 1, true);
  g.applyQuaternion(new Quaternion().setFromUnitVectors(UP, d.clone().normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return g;
}

/** A direction `elev` radians off vertical, at azimuth `az`. */
const dir = (az: number, elev: number) => new Vector3(Math.sin(elev) * Math.cos(az), Math.cos(elev), Math.sin(elev) * Math.sin(az));

// Leaf tints (multipliers on the canopy colour): each species reads differently at dusk.
const TINT = {
  broadleaf: [1.1, 1.18, 0.86] as [number, number, number],
  columnar: [0.72, 0.95, 0.92] as [number, number, number],
  birch: [1.5, 1.55, 0.98] as [number, number, number],
  shrub: [1.0, 1.22, 0.92] as [number, number, number],
};

function vary(t: [number, number, number], r: () => number): [number, number, number] {
  const k = 0.85 + r() * 0.3;
  return [t[0] * k * (0.95 + r() * 0.1), t[1] * k, t[2] * k * (0.95 + r() * 0.1)];
}

/** A spreading deciduous tree: trunk, 4–6 scaffold limbs, forking branches, leaf masses at tips. */
function broadleaf(x: number, z: number, s: number, seed: number, out: TreeParts) {
  const r = rng(seed);
  const base = new Vector3(x, 0, z);
  const lean = dir(r() * Math.PI * 2, 0.04 + r() * 0.06);
  const fork = base.clone().addScaledVector(lean, (2.6 + r() * 0.9) * s);
  out.bark.push(limb(base.clone().setY(-0.2), base.clone().setY(0.6 * s), 0.5 * s, 0.3 * s, 9)); // root flare
  out.bark.push(limb(base, fork, 0.32 * s, 0.22 * s, 9));
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const az = (i / n) * Math.PI * 2 + r() * 0.8;
    const d1 = dir(az, 0.5 + r() * 0.45);
    const len = (3.0 + r() * 1.6) * s;
    const end = fork.clone().addScaledVector(d1, len);
    out.bark.push(limb(fork, end, 0.17 * s, 0.07 * s));
    // Two or three branches fork off the outer part of each scaffold.
    const m = 2 + Math.floor(r() * 2);
    for (let j = 0; j < m; j++) {
      const from = fork.clone().lerp(end, 0.55 + r() * 0.35);
      const d2 = dir(az + (r() - 0.5) * 1.4, Math.max(0.15, 0.35 + (r() - 0.5) * 0.8));
      const tip = from.clone().addScaledVector(d2, (1.4 + r() * 1.3) * s);
      out.bark.push(limb(from, tip, 0.07 * s, 0.025 * s, 6));
      const rr = (1.2 + r() * 0.8) * s;
      out.crowns.push({ x: tip.x, y: tip.y + 0.3 * s, z: tip.z, rx: rr, ry: rr * (0.65 + r() * 0.2), rz: rr * (0.85 + r() * 0.3), cards: 20, card: 1.35 * s, tint: vary(TINT.broadleaf, r) });
    }
    const rr = (1.3 + r() * 0.6) * s;
    out.crowns.push({ x: end.x, y: end.y + 0.4 * s, z: end.z, rx: rr, ry: rr * 0.75, rz: rr, cards: 18, card: 1.3 * s, tint: vary(TINT.broadleaf, r) });
  }
  // A few inner masses keep the crown from looking hollow from below.
  for (let k = 0; k < 2; k++) {
    const c = fork.clone().add(new Vector3((r() - 0.5) * 2 * s, (2.2 + r() * 1.5) * s, (r() - 0.5) * 2 * s));
    out.crowns.push({ x: c.x, y: c.y, z: c.z, rx: 1.6 * s, ry: 1.1 * s, rz: 1.6 * s, cards: 16, card: 1.4 * s, tint: vary(TINT.broadleaf, r) });
  }
}

/** A cypress/poplar: a short trunk and stacked, tapering leaf masses — the vertical accent. */
function columnar(x: number, z: number, s: number, seed: number, out: TreeParts) {
  const r = rng(seed);
  const h = (10 + r() * 3) * s;
  out.bark.push(limb(new Vector3(x, -0.1, z), new Vector3(x, h * 0.75, z), 0.22 * s, 0.06 * s, 7));
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = (1.0 + t * (h / s - 1.8)) * s;
    const rad = (1.25 * Math.sin(Math.PI * (0.12 + t * 0.8)) * (1 - t * 0.55) + 0.2) * s;
    out.crowns.push({ x: x + (r() - 0.5) * 0.3 * s, y, z: z + (r() - 0.5) * 0.3 * s, rx: rad, ry: 1.0 * s, rz: rad, cards: 16, card: 0.95 * s, tint: vary(TINT.columnar, r) });
  }
}

/** A clump of birch: three slender pale stems leaning apart, light airy crowns up high. */
function birch(x: number, z: number, s: number, seed: number, out: TreeParts) {
  const r = rng(seed);
  for (let k = 0; k < 3; k++) {
    const az = (k / 3) * Math.PI * 2 + r();
    const base = new Vector3(x + Math.cos(az) * 0.25 * s, 0, z + Math.sin(az) * 0.25 * s);
    const d = dir(az, 0.1 + r() * 0.12);
    const top = base.clone().addScaledVector(d, (7.5 + r() * 2.5) * s);
    out.pale.push(limb(base.clone().setY(-0.1), top, 0.13 * s, 0.04 * s, 8));
    for (let j = 0; j < 4; j++) {
      const from = base.clone().lerp(top, 0.45 + j * 0.13);
      const d2 = dir(az + (r() - 0.5) * 2.5, 0.8 + r() * 0.5);
      const tip = from.clone().addScaledVector(d2, (1.0 + r() * 0.9) * s);
      out.pale.push(limb(from, tip, 0.035 * s, 0.012 * s, 5));
      out.crowns.push({ x: tip.x, y: tip.y, z: tip.z, rx: 0.95 * s, ry: 0.8 * s, rz: 0.95 * s, cards: 12, card: 0.9 * s, tint: vary(TINT.birch, r) });
    }
    out.crowns.push({ x: top.x, y: top.y, z: top.z, rx: 1.1 * s, ry: 1.0 * s, rz: 1.1 * s, cards: 14, card: 0.9 * s, tint: vary(TINT.birch, r) });
  }
}

/** A shrub: several overlapping leaf masses hugging the ground. */
export function shrub(x: number, z: number, s: number, seed: number, out: TreeParts) {
  const r = rng(seed);
  const n = 3 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 0.9 * s;
    const rad = (0.7 + r() * 0.6) * s;
    out.crowns.push({ x: x + Math.cos(a) * d, y: rad * 0.7, z: z + Math.sin(a) * d, rx: rad, ry: rad * 0.75, rz: rad, cards: 14, card: 0.95 * s, tint: vary(TINT.shrub, r) });
  }
}

export function tree(species: Species, x: number, z: number, s: number, seed: number, out: TreeParts) {
  if (species === "columnar") columnar(x, z, s, seed, out);
  else if (species === "birch") birch(x, z, s, seed, out);
  else broadleaf(x, z, s, seed, out);
}
