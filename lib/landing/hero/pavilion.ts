// The landing hero's building: a pavilion by a reflecting pool — a long glass ground floor under a
// thin, deep roof; a timber-clad upper volume cantilevering out over the water; a stone core. It is
// shown going from sketch to finished render, which is what Cerion does, so the sketch, the massing
// model and the render all come from this one model and line up exactly.
//
// Procedural (no model files). `apply(look, world)` sets the appearance; the hero controller
// (lib/landing/hero/heroScene.ts) animates it and runs the render sweep.
import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
  Fog,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  MeshLambertMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { HeroLook } from "./story";
import { TILE_M, type PavilionMaps, type SurfaceMaps } from "./textures";
import { buildFurnishings, mergeBucket, type Buckets, type PlantCrown } from "./furniture";
import { shrub, tree, type Species, type TreeParts } from "./trees";

export interface CameraSpec {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** Shift the picture down by this fraction of the frame height (room for a headline above). */
  shiftY?: number;
}

// ── Geometry helpers ─────────────────────────────────────────────────────────────────────────────
type B = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number];
function box([x0, x1, y0, y1, z0, z1]: B): BufferGeometry {
  const g = new BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}
const merged = (boxes: B[]) => mergeGeometries(boxes.map(box)) as BufferGeometry;

function hash01(n: number) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * World-space UVs by box projection: each face takes the two axes it spans, in units of `tile`
 * metres, so a texture keeps its real-world scale on every face of every size of box.
 */
function boxUV(g: BufferGeometry, tile: number): BufferGeometry {
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * Give a material its surface maps, faded in by a shared uniform instead of switched on: the
 * clay model has no texture, the finished model has full texture, and nothing recompiles between.
 */
function withSurface(m: MeshStandardMaterial, maps: SurfaceMaps, mix: { value: number }): MeshStandardMaterial {
  m.map = maps.map;
  m.roughnessMap = maps.roughnessMap;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSurface = mix;
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float uSurface;\nvoid main() {")
      .replace(
        "#include <map_fragment>",
        "#ifdef USE_MAP\n  diffuseColor *= mix( vec4( 1.0 ), texture2D( map, vMapUv ), uSurface );\n#endif",
      );
  };
  m.customProgramCacheKey = () => "cerion-surface";
  return m;
}

/** A distant ridgeline: a strip of terrain along x whose height follows a fractal profile. */
function ridgeGeometry(z: number, height: number, seed: number): BufferGeometry {
  const g = new PlaneGeometry(4200, 500, 280, 12).rotateX(-Math.PI / 2);
  const p = g.getAttribute("position");
  const profile = (x: number) => {
    let h = 0;
    let amp = 1;
    let freq = 1 / 900;
    for (let o = 0; o < 5; o++) {
      h += amp * (0.5 + 0.5 * Math.sin(x * freq * Math.PI * 2 + seed * (o + 1) * 1.7 + Math.sin(x * freq * 3.1 + o) * 0.8));
      amp *= 0.48;
      freq *= 2.1;
    }
    return h / 1.9;
  };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const back = (250 - (p.getZ(i) + 250)) / 500; // 0 at the front edge, 1 at the back
    const crest = Math.sin(Math.min(1, back * 1.6) * Math.PI * 0.5);
    p.setY(i, -2 + profile(x) * height * crest);
    p.setZ(i, p.getZ(i) + z);
  }
  g.computeVertexNormals();
  return g;
}

/** Vertex colours rising from 0.45 at y0 to 1 at y1: rooms lit from the ceiling. */
function lit(g: BufferGeometry, y0: number, y1: number): BufferGeometry {
  const p = g.getAttribute("position");
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)));
    const v = 0.45 + 0.55 * t * t;
    c.set([v, v * 0.96, v * 0.9], i * 3);
  }
  g.setAttribute("color", new Float32BufferAttribute(c, 3));
  return g;
}

// ── Dimensions (metres). x along the pavilion, z toward the viewer, y up. ───────────────────────
const DECK: B = [-27, 26, 0, 0.5, -11, 8];
const GLASS: B = [-20, 14, 0.5, 4.1, -7, 5];
const ROOF: B = [-24, 17.5, 4.1, 4.42, -10, 8.2];
const CORE: B = [14, 20.5, 0.5, 4.1, -7.5, 5];
const UPPER: B = [-11.5, -0.5, 4.42, 7.9, -8, 16];
const UPPER_ROOF: B = [-11.9, -0.1, 7.9, 8.15, -8.4, 16.4];
const POOL_Y = 0.22;
const POOL: [number, number, number, number] = [-34, 40, 8, 70]; // x0, x1, z0, z1
export const BUILDING_TOP = UPPER_ROOF[3];

// ── Palette ──────────────────────────────────────────────────────────────────────────────────────
const P = {
  stage: new Color("#0b0d10"),
  stageFloor: new Color("#1a1d22"),
  line: new Color("#e9e6e1"),
  clay: new Color("#d6d2cc"),
  concrete: new Color("#e6e2db"),
  deck: new Color("#cdc5b8"),
  coreStone: new Color("#8f857a"),
  timber: new Color("#8d5b34"),
  glass: new Color("#0d171c"),
  mullion: new Color("#1c1f22"),
  floor: new Color("#a88964"),
  fabric: new Color("#b4a996"),
  accent: new Color("#9a4e32"),
  rug: new Color("#8a7d6b"),
  oak: new Color("#a3744a"),
  books: new Color("#ffffff"),
  leather: new Color("#7a4526"),
  ceramic: new Color("#ece7de"),
  brass: new Color("#c09a5f"),
  textile: new Color("#ffffff"),
  paleBark: new Color("#b9b2a6"),
  fire: new Color("#ff8a3d"),
  hill: new Color("#1d2030"),
  canopy: new Color("#18201a"),
  trunk: new Color("#261f1a"),
  roomOff: new Color("#2a2826"),
  roomOn: new Color("#ffcf96"),
  deckLight: new Color("#ffb66e"),
};

// Low sun just below the horizon behind the building, left: the glow the whole dusk is lit from.
const SUN_DIR = new Vector3(-0.62, 0.05, -0.78).normalize();

/**
 * The finished render's light. "dusk" is the hero's; the others are the landing's example project
 * (lib/landing/session.ts) — the same building and camera under a different sky, like a revision.
 */
export type PavilionMood = "dusk" | "day" | "golden" | "blueHour" | "overcast";

interface MoodSpec {
  sky: { top: string; mid: string; horizon: string; below: string; glow: string };
  sunDir: Vector3;
  sun: { color: string; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  fog: string;
  /** Lawn, distant ridges and tree canopy — the landscape reads darker the lower the light. */
  land: { grass: string; hill: string; canopy: string };
  /** 0..1: how lit the interior, the lamps and the deck lights are. */
  interior: number;
  exposure: number;
  /** Image-based light from the sky onto the materials. */
  ibl: number;
}

const MOODS: Record<PavilionMood, MoodSpec> = {
  dusk: {
    sky: { top: "#0b1433", mid: "#34406f", horizon: "#e3895c", below: "#1d1c22", glow: "#ffb070" },
    sunDir: SUN_DIR,
    sun: { color: "#ffae78", intensity: 0.9 },
    hemi: { sky: "#7d8cc4", ground: "#2a2522", intensity: 0.55 },
    fog: "#4a4862",
    land: { grass: "#2a3124", hill: "#1d2030", canopy: "#18201a" },
    interior: 1,
    exposure: 1.05,
    ibl: 0.9,
  },
  day: {
    sky: { top: "#2f6db8", mid: "#76a9e0", horizon: "#d9e7f1", below: "#9aa2a3", glow: "#fff6e0" },
    sunDir: new Vector3(0.5, 0.78, 0.38).normalize(),
    sun: { color: "#fff4e2", intensity: 3.1 },
    hemi: { sky: "#b9d2f2", ground: "#3b3a30", intensity: 0.85 },
    fog: "#b7c6d4",
    land: { grass: "#5d6c44", hill: "#7d8b99", canopy: "#3f5c35" },
    interior: 0.08,
    exposure: 0.92,
    ibl: 0.8,
  },
  golden: {
    sky: { top: "#2c5596", mid: "#8aa6cc", horizon: "#ffc890", below: "#5d5146", glow: "#ffb25e" },
    sunDir: new Vector3(0.86, 0.13, 0.49).normalize(),
    sun: { color: "#ffbf7e", intensity: 2.6 },
    hemi: { sky: "#9db1d6", ground: "#3a2f26", intensity: 0.6 },
    fog: "#c7a58a",
    land: { grass: "#58623c", hill: "#8a7a80", canopy: "#3d522d" },
    interior: 0.45,
    exposure: 1.0,
    ibl: 0.85,
  },
  blueHour: {
    sky: { top: "#040a1e", mid: "#1b2656", horizon: "#6b6ea4", below: "#141522", glow: "#8f86c2" },
    sunDir: SUN_DIR,
    sun: { color: "#9aa4ff", intensity: 0.35 },
    hemi: { sky: "#5b6aa6", ground: "#1d1c24", intensity: 0.45 },
    fog: "#2b3050",
    land: { grass: "#1e251f", hill: "#161b2e", canopy: "#121812" },
    interior: 1.25,
    exposure: 1.18,
    ibl: 0.8,
  },
  overcast: {
    sky: { top: "#8c969f", mid: "#a9b1b8", horizon: "#cdd1d3", below: "#7f8588", glow: "#dfe2e3" },
    sunDir: new Vector3(0.2, 0.9, 0.35).normalize(),
    sun: { color: "#e8ecf0", intensity: 0.7 },
    hemi: { sky: "#d6dce2", ground: "#4a4a44", intensity: 1.15 },
    fog: "#b1b6ba",
    land: { grass: "#505c42", hill: "#8f979e", canopy: "#35462f" },
    interior: 0.3,
    exposure: 0.98,
    ibl: 0.95,
  },
};

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uBelow; uniform vec3 uStage; uniform vec3 uGlow; uniform vec3 uSun;
uniform float uWorld;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  // Three-stop dusk gradient, with a warm glow around the set sun.
  vec3 c = h > 0.0
    ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.07, h)), uTop, smoothstep(0.05, 0.4, h))
    : mix(uHorizon, uBelow, smoothstep(0.0, -0.05, h));
  float s = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
  c += uGlow * pow(s, 6.0) * (1.0 - smoothstep(0.0, 0.3, abs(h))) * 0.55;
  // A thin layer of stratus, projected onto a plane overhead: lit pink-orange low down and toward
  // the set sun, blue-grey higher up — the detail that makes a dusk sky read as photographed.
  if (h > 0.0) {
    vec2 q = d.xz / (h + 0.04) * 0.35;
    float n = fbm(q * vec2(0.7, 2.2) + vec2(4.0, 9.0));
    float cover = smoothstep(0.5, 0.78, n) * smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.18, 0.55, h));
    vec3 lit = mix(uGlow * 1.25, uMid * 1.4, smoothstep(0.02, 0.22, h));
    lit = mix(lit, uGlow * 1.6, pow(s, 4.0) * 0.6);
    c = mix(c, lit, cover * 0.8);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  // The stage colour skips tone mapping so the backdrop matches the fogged floor exactly.
  gl_FragColor.rgb = mix(uStage, gl_FragColor.rgb, uWorld);
  #include <colorspace_fragment>
}`;

function skyMaterial(world: number, mood: MoodSpec = MOODS.dusk) {
  return new ShaderMaterial({
    uniforms: {
      uTop: { value: new Color(mood.sky.top) },
      uMid: { value: new Color(mood.sky.mid) },
      uHorizon: { value: new Color(mood.sky.horizon) },
      uBelow: { value: new Color(mood.sky.below) },
      uStage: { value: P.stage.clone() },
      uGlow: { value: new Color(mood.sky.glow) },
      uSun: { value: mood.sunDir.clone() },
      uWorld: { value: world },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
}

// The pool: the reflection, rippled slightly and darkened toward the viewer (Fresnel), so it reads as
// water rather than a mirror.
const WATER_VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vUv;
varying vec3 vWorld;
void main() {
  vUv = textureMatrix * vec4(position, 1.0);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WATER_FRAG = /* glsl */ `
uniform vec3 color; uniform vec3 uDeep; uniform sampler2D tDiffuse;
varying vec4 vUv;
varying vec3 vWorld;
void main() {
  vec4 uv = vUv;
  float n = sin(vWorld.x * 0.8 + sin(vWorld.z * 0.35) * 2.0) * 0.6 + sin(vWorld.z * 1.9 + vWorld.x * 0.21) * 0.4;
  uv.x += n * 0.0008 * uv.w;
  uv.y += n * 0.0022 * uv.w;
  vec3 refl = texture2DProj(tDiffuse, uv).rgb;
  vec3 v = normalize(cameraPosition - vWorld);
  float fresnel = 0.25 + 0.75 * pow(1.0 - max(v.y, 0.0), 4.0);
  gl_FragColor = vec4(mix(uDeep, refl * color, fresnel), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Pavilion {
  scene: Scene;
  /** The solid building and ground only, for the ambient-occlusion pass (see heroScene.ts). */
  aoScene: Scene;
  camera: PerspectiveCamera;
  /** `world` 0 = the model on the dark stage (sketch / massing / materials), 1 = the finished render. */
  apply(look: HeroLook, world: 0 | 1): void;
  /** The finished render's light (default "dusk"); takes effect on the next apply(). */
  setMood(mood: PavilionMood): void;
  /** Recolour the timber cladding (a material revision), or null for the timber. Next apply(). */
  setCladding(color: string | null): void;
  setCamera(c: CameraSpec, aspect: number): void;
  dispose(): void;
}

export function buildPavilion(
  renderer: WebGLRenderer,
  textures: PavilionMaps,
  opts: { shadowSize?: number; reflectionSize?: number } = {},
): Pavilion {
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 16 / 9, 0.5, 4000);
  const pmrem = new PMREMGenerator(renderer);
  const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  // The sky as image-based light, one per mood, built the first time that mood is used.
  const skyEnvs = new Map<PavilionMood, Texture>();
  const skyEnv = (mood: PavilionMood): Texture => {
    let tex = skyEnvs.get(mood);
    if (!tex) {
      const s = new Scene();
      const m = skyMaterial(1, MOODS[mood]);
      s.add(new Mesh(new SphereGeometry(10, 48, 24), m));
      tex = pmrem.fromScene(s, 0).texture;
      m.dispose();
      skyEnvs.set(mood, tex);
    }
    return tex;
  };
  let mood: PavilionMood = "dusk";
  let cladding: Color | null = null;
  skyEnv(mood);

  // ── Lights, sky, fog ───────────────────────────────────────────────────────────────────────────
  const hemi = new HemisphereLight(0xffffff, 0x444444, 0.6);
  const sun = new DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  const shadow = opts.shadowSize ?? 2048;
  sun.shadow.mapSize.set(shadow, shadow);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 10, far: 500 });
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  const skyMat = skyMaterial(0);
  const sky = new Mesh(new SphereGeometry(2500, 64, 32), skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  const fog = new Fog(P.stage.clone(), 120, 900);
  scene.fog = fog;

  // The structure rises behind this plane: everything above `constant` is cut away.
  const riser = new Plane(new Vector3(0, -1, 0), BUILDING_TOP + 1);
  const clip = [riser];

  // ── Materials: each blends from clay to its real finish ─────────────────────────────────────────
  const std = (roughness = 0.85, metalness = 0) =>
    new MeshStandardMaterial({ color: P.clay.clone(), roughness, metalness, clippingPlanes: clip, clipShadows: true });
  // 0 → smooth clay, 1 → full surface texture (driven with the materials stage in `apply`).
  const surface = { value: 0 };
  const { foliage: foliageMap, ...maps } = textures;
  const M = {
    concrete: withSurface(std(1), maps.concrete, surface),
    deck: withSurface(std(1), maps.deck, surface),
    core: withSurface(std(1), maps.stone, surface),
    cladding: withSurface(std(1), maps.timber, surface),
    glass: new MeshStandardMaterial({ color: P.clay.clone(), roughness: 0.9, metalness: 0, transparent: true, opacity: 1, clippingPlanes: clip }),
    mullion: std(0.4, 0.6),
    floor: withSurface(std(0.9), maps.deck, surface),
    fabric: std(1),
    accent: std(1),
    rug: std(1),
    oak: withSurface(std(1), maps.timber, surface),
    books: new MeshStandardMaterial({ color: P.clay.clone(), roughness: 0.8, vertexColors: true, clippingPlanes: clip, clipShadows: true }),
    leather: std(0.55),
    ceramic: std(0.35),
    brass: std(0.32, 1),
    textile: new MeshStandardMaterial({ color: P.clay.clone(), roughness: 0.95, vertexColors: true, clippingPlanes: clip, clipShadows: true }),
  };
  const FINISH: Record<keyof typeof M, Color> = {
    concrete: P.concrete,
    deck: P.deck,
    core: P.coreStone,
    cladding: P.timber,
    glass: P.glass,
    mullion: P.mullion,
    floor: P.floor,
    fabric: P.fabric,
    accent: P.accent,
    rug: P.rug,
    oak: P.oak,
    books: P.books,
    leather: P.leather,
    ceramic: P.ceramic,
    brass: P.brass,
    textile: P.textile,
  };
  // Self-lit rooms. In the finished render they are HDR (brighter than white) so the bloom picks
  // them up; vertex colours shade each from a dimmer floor to a bright ceiling (see `lit`).
  const rooms = new MeshBasicMaterial({ color: P.roomOff.clone(), clippingPlanes: clip, vertexColors: true, map: maps.timber.map });
  const ceiling = new MeshBasicMaterial({ color: P.roomOff.clone(), clippingPlanes: clip });
  const lamps = new MeshBasicMaterial({ color: P.roomOff.clone(), clippingPlanes: clip });
  const fire = new MeshBasicMaterial({ color: P.roomOff.clone(), clippingPlanes: clip });
  // Outdoor lighting (lanterns, bollards, the pool strip) is dimmer than the lamps indoors.
  const garden = new MeshBasicMaterial({ color: P.roomOff.clone(), clippingPlanes: clip });
  // The lawn plane is 6 km across; repeat the 8 m tile over it (mipmaps average it out far away).
  maps.grass.map.repeat.set(6000 / TILE_M.grass, 6000 / TILE_M.grass);
  const world = {
    // Lambert: no specular, so the stage floor stays matte black at grazing angles. The lawn
    // texture is swapped in with the finished world (a one-off program, compiled in warm-up).
    ground: new MeshLambertMaterial({ color: P.stageFloor.clone() }),
    hill: new MeshStandardMaterial({ color: P.hill.clone(), roughness: 1 }),
    foliage: new MeshStandardMaterial({
      color: P.canopy.clone(),
      map: foliageMap,
      alphaTest: 0.45,
      side: DoubleSide,
      roughness: 0.9,
    }),
    trunk: new MeshStandardMaterial({ color: P.trunk.clone(), roughness: 1 }),
    birch: new MeshStandardMaterial({ color: P.paleBark.clone(), roughness: 0.9 }),
  };
  world.ground.map = maps.grass.map;

  // ── Build ──────────────────────────────────────────────────────────────────────────────────────
  const edgeSources: BufferGeometry[] = [];
  const add = (geo: BufferGeometry, mat: MeshStandardMaterial | MeshBasicMaterial, o: { cast?: boolean; edges?: boolean; interior?: boolean } = {}) => {
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = o.cast ?? true;
    mesh.receiveShadow = true;
    mesh.userData.interior = !!o.interior;
    scene.add(mesh);
    if (o.edges ?? true) edgeSources.push(geo);
    return mesh;
  };

  const ground = new Mesh(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), world.ground);
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const hills = new Group();
  // Two ridgelines at different depths — fractal profiles, so the skyline is irregular like real
  // terrain, and the haze separates the ranges (aerial perspective).
  const ridge = (z: number, h: number, seed: number) => new Mesh(ridgeGeometry(z, h, seed), world.hill);
  hills.add(ridge(-620, 30, 3), ridge(-1080, 75, 8));
  scene.add(hills);

  add(boxUV(box(DECK), TILE_M.deck), M.deck, { cast: false });
  const [px0, px1, pz0, pz1] = POOL;
  // Site elements (pool copings, a garden wall) belong to the finished world, not the drawing.
  const site = new Group();
  const coping = new Mesh(boxUV(merged([[px0 - 0.6, px0, 0, 0.5, pz0, pz1], [px1, px1 + 0.6, 0, 0.5, pz0, pz1]]), TILE_M.deck), M.deck);
  const wall = new Mesh(boxUV(box([-44, -27, 0, 1.3, -4, -3.4]), TILE_M.stone), M.core);
  coping.receiveShadow = wall.receiveShadow = wall.castShadow = true;
  site.add(coping, wall);
  scene.add(site);
  // (Garden lighting and path are added to `site` once the furnishings are built, below.)
  const stones: B[] = [];
  for (let i = 0; i < 7; i++) {
    const z = pz0 + 1.6 + i * 3.4;
    const x = 5.5 + Math.sin(i * 0.9) * 1.2;
    stones.push([x - 1.1, x + 1.1, POOL_Y, 0.42, z - 0.8, z + 0.8]);
  }
  add(boxUV(merged(stones), TILE_M.deck), M.deck);

  add(boxUV(box([GLASS[0], GLASS[1], 0.5, 0.62, GLASS[4], GLASS[5]]), TILE_M.deck), M.floor, { edges: false, interior: true });
  const roomPanels: B[] = [];
  for (let x = GLASS[0] + 0.3; x < GLASS[1] - 1; x += 4.2) roomPanels.push([x, x + 3.9, 0.62, 3.9, GLASS[4] + 0.4, GLASS[4] + 0.6]);
  roomPanels.push([GLASS[0] + 0.4, GLASS[0] + 0.6, 0.62, 3.9, GLASS[4] + 0.5, GLASS[5] - 0.5]);
  add(boxUV(lit(merged(roomPanels), 0.62, 3.9), TILE_M.timber), rooms, { cast: false, edges: false, interior: true });
  add(box([GLASS[0] + 0.2, GLASS[1] - 0.2, 3.95, 4.05, GLASS[4] + 0.2, GLASS[5] - 0.2]), ceiling, { cast: false, edges: false, interior: true });
  // Furniture and dressing (./furniture.ts), merged per material. Interior pieces appear once the
  // model has materials; deck pieces are part of the model and drawn in the sketch; garden lighting
  // belongs to the finished world.
  const furn = buildFurnishings();
  const dress = (b: Buckets, o: { interior?: boolean; edges?: boolean; into?: Group; glow?: MeshBasicMaterial }) => {
    const put = (list: BufferGeometry[], mat: MeshStandardMaterial | MeshBasicMaterial, extra: { uv?: number; edges?: boolean; cast?: boolean } = {}) => {
      const g = mergeBucket(list);
      if (!g) return;
      if (extra.uv) boxUV(g, extra.uv);
      if (o.into) {
        const mesh = new Mesh(g, mat);
        mesh.castShadow = extra.cast ?? true;
        mesh.receiveShadow = true;
        o.into.add(mesh);
        return;
      }
      // Sketch lines come from each piece's outline boxes (below), not its soft detailed surfaces.
      add(g, mat, { interior: o.interior, edges: false, cast: extra.cast });
    };
    if (o.edges) {
      const outline = mergeBucket(b.outline);
      if (outline) edgeSources.push(outline);
    }
    put(b.fabric, M.fabric);
    put(b.accent, M.accent);
    put(b.rug, M.rug, { edges: false, cast: false });
    put(b.wood, M.oak, { uv: TILE_M.timber });
    put(b.metal, M.mullion, { edges: false });
    put(b.stone, M.concrete, { uv: TILE_M.concrete });
    put(b.books, M.books, { edges: false });
    put(b.leather, M.leather);
    put(b.ceramic, M.ceramic);
    put(b.brass, M.brass, { edges: false });
    put(b.textile, M.textile, { edges: false });
    put(b.glow, o.glow ?? lamps, { edges: false, cast: false });
    put(b.fire, fire, { edges: false, cast: false });
  };
  dress(furn.interior, { interior: true });
  dress(furn.exterior, { edges: true, glow: garden });
  dress(furn.site, { into: site, glow: garden });
  const glassMesh = add(box(GLASS), M.glass, { cast: false });
  glassMesh.renderOrder = 2;
  const mullions: B[] = [];
  for (let x = GLASS[0]; x <= GLASS[1] + 0.01; x += 2.125) {
    mullions.push([x - 0.05, x + 0.05, 0.5, 4.1, GLASS[5] - 0.05, GLASS[5] + 0.08]);
    mullions.push([x - 0.05, x + 0.05, 0.5, 4.1, GLASS[4] - 0.08, GLASS[4] + 0.05]);
  }
  for (let z = GLASS[4]; z <= GLASS[5] + 0.01; z += 2) mullions.push([GLASS[0] - 0.08, GLASS[0] + 0.05, 0.5, 4.1, z - 0.05, z + 0.05]);
  add(merged(mullions), M.mullion);

  add(boxUV(box(ROOF), TILE_M.concrete), M.concrete);
  add(boxUV(box(CORE), TILE_M.stone), M.core);

  // Globe pendants over the dining table and the kitchen island (the interior point lights below
  // do the actual lighting; 0 on the stage — see `spill` for why they're always there).
  const pendants = furn.pendants.map(({ x, y, z }) => {
    const g = new SphereGeometry(0.2, 16, 10);
    g.translate(x, y, z);
    return g;
  });
  add(mergeGeometries(pendants) as BufferGeometry, lamps, { cast: false, edges: false, interior: true });

  // Upper volume: solid timber-clad body + glazed "lantern" at the pool end, battens over both.
  const [ux0, ux1, uy0, uy1, uz0, uz1] = UPPER;
  const lantern = uz1 - 4.2;
  add(boxUV(box([ux0 + 0.12, ux1 - 0.12, uy0, uy1, uz0, lantern]), TILE_M.timber), M.cladding);
  add(boxUV(box([ux0 + 0.12, ux1 - 0.12, uy0, uy0 + 0.25, lantern, uz1]), TILE_M.concrete), M.concrete);
  const battens: B[] = [];
  for (let z = uz0 + 0.2; z < uz1 - 0.1; z += 0.42) {
    battens.push([ux0 - 0.05, ux0 + 0.12, uy0 + 0.05, uy1 - 0.05, z, z + 0.16]);
    battens.push([ux1 - 0.12, ux1 + 0.05, uy0 + 0.05, uy1 - 0.05, z, z + 0.16]);
  }
  add(boxUV(merged(battens), TILE_M.timber), M.cladding);
  const lanternGlass = add(
    merged([
      [ux0 + 0.3, ux1 - 0.3, uy0 + 0.25, uy1, uz1 - 0.1, uz1],
      [ux0 + 0.12, ux0 + 0.2, uy0 + 0.25, uy1, lantern, uz1],
      [ux1 - 0.2, ux1 - 0.12, uy0 + 0.25, uy1, lantern, uz1],
    ]),
    M.glass,
    { cast: false, edges: false },
  );
  lanternGlass.renderOrder = 2;
  add(lit(box([ux0 + 0.3, ux1 - 0.3, uy0 + 0.25, uy1 - 0.05, lantern, lantern + 0.15]), uy0 + 0.25, uy1), rooms, { cast: false, edges: false, interior: true });
  add(box([ux0 + 0.3, ux1 - 0.3, uy1 - 0.2, uy1 - 0.1, lantern, uz1 - 0.2]), ceiling, { cast: false, edges: false, interior: true });
  add(boxUV(box(UPPER_ROOF), TILE_M.concrete), M.concrete);

  // ── The details that make it read as built rather than modelled ────────────────────────────────
  // A dark steel fascia wraps both roof slabs, dropping just below their soffits.
  const fascia = ([x0, x1, y0, y1, z0, z1]: B, t: number, drop: number): B[] => [
    [x0 - t, x1 + t, y0 - drop, y1 + 0.02, z1, z1 + t],
    [x0 - t, x1 + t, y0 - drop, y1 + 0.02, z0 - t, z0],
    [x0 - t, x0, y0 - drop, y1 + 0.02, z0, z1],
    [x1, x1 + t, y0 - drop, y1 + 0.02, z0, z1],
  ];
  add(merged([...fascia(ROOF, 0.045, 0.07), ...fascia(UPPER_ROOF, 0.04, 0.05)]), M.mullion);
  // Two slender columns carry the far corners of the west cantilever; a downpipe runs down the core.
  const round = (x: number, z: number, y0: number, y1: number, r: number) => new CylinderGeometry(r, r, y1 - y0, 24).translate(x, (y0 + y1) / 2, z);
  add(mergeGeometries([round(-23.55, 7.8, 0.5, 4.1, 0.07), round(-23.55, -9.6, 0.5, 4.1, 0.07)]) as BufferGeometry, M.mullion);
  add(round(20.42, 4.86, 0.5, 4.1, 0.05), M.mullion, { edges: false });
  // Pulls on the sliding doors, and two steps down from the deck to the garden path.
  const pulls: B[] = [-15.6, -3.0, 7.7].map((x): B => [x - 0.015, x + 0.015, 1.25, 2.25, GLASS[5] + 0.02, GLASS[5] + 0.06]);
  add(merged(pulls), M.mullion, { edges: false });
  add(boxUV(merged([[-27.9, -27, 0, 0.17, 0.9, 2.9], [-27.45, -27, 0.17, 0.34, 0.9, 2.9]]), TILE_M.deck), M.deck);
  // Downlights in the soffit over the deck (finished world only, like the garden lighting).
  const downlights: BufferGeometry[] = [];
  for (let x = -22.3; x < 13; x += 3.4) downlights.push(new CylinderGeometry(0.075, 0.075, 0.012, 16).translate(x, GLASS[3] - 0.012, 6.9));
  for (let z = -8; z < 5; z += 3.2) downlights.push(new CylinderGeometry(0.075, 0.075, 0.012, 16).translate(-22.2, GLASS[3] - 0.012, z));
  site.add(new Mesh(mergeGeometries(downlights) as BufferGeometry, garden));

  // Trees and shrubs: part of the world, not the model — they appear with the finished render.
  // Each is grown in ./trees.ts (trunk, scaffold limbs, branches, leaf masses at the tips); every
  // leaf mass is a cloud of foliage cards (alpha cut-out leaf clumps), which gives the ragged,
  // see-through silhouettes real crowns have against a dusk sky. Per-card colour variation keeps
  // the canopy from reading as one flat green.
  const treeDefs: [species: Species, x: number, z: number, scale: number][] = [
    ["broadleaf", -38, -34, 0.8], ["broadleaf", -27, -44, 0.95], ["columnar", -19, -38, 0.8], ["columnar", -16.5, -39, 0.72],
    ["broadleaf", -12, -41, 0.75], ["broadleaf", 2, -50, 0.9], ["columnar", 9, -44, 0.85], ["broadleaf", 18, -42, 0.8],
    ["broadleaf", 33, -52, 0.95], ["broadleaf", -48, -14, 0.7], ["broadleaf", 46, -26, 0.75], ["columnar", 52, -33, 0.9],
    ["broadleaf", 60, -40, 0.85], ["broadleaf", -60, -30, 1], ["broadleaf", 74, -58, 1.05], ["broadleaf", -8, -62, 1.1],
    // A birch clump at the east end of the deck, and one by the garden path.
    ["birch", 23.8, -8.8, 0.62], ["birch", -40, -4, 0.8],
  ];
  const shrubDefs: [x: number, z: number, scale: number][] = [
    [-25, -12.5, 1], [-20.5, -13.2, 0.8], [-9, -13, 0.9], [7, -12.8, 0.85], [22, -12.4, 1], [27.5, -6, 0.9], [28, 2, 0.8], [-29, 3.5, 0.9], [-30, -5, 1.1],
  ];
  const grove: TreeParts = { bark: [], pale: [], crowns: [] };
  treeDefs.forEach(([sp, x, z, s], i) => tree(sp, x, z, s, 101 + i * 37, grove));
  shrubDefs.forEach(([x, z, s], i) => shrub(x, z, s, 7 + i * 13, grove));
  const crowns: PlantCrown[] = [...grove.crowns, ...furn.plants];
  const cardCount = crowns.reduce((n, c) => n + c.cards, 0);
  const foliage = new InstancedMesh(new PlaneGeometry(1, 1), world.foliage, cardCount);
  const dummy = new Object3D();
  const leaf = new Color();
  let ci = 0;
  crowns.forEach((c, k) => {
    const [tr, tg, tb] = c.tint ?? [1, 1, 1];
    for (let i = 0; i < c.cards; i++) {
      const a = hash01(k * 977 + i * 3) * Math.PI * 2;
      const b = Math.acos(2 * hash01(k * 977 + i * 3 + 1) - 1);
      // Biased toward the surface of the mass, where leaves catch the light.
      const r = 0.35 + Math.sqrt(hash01(k * 977 + i * 3 + 2)) * 0.6;
      dummy.position.set(c.x + Math.sin(b) * Math.cos(a) * c.rx * r, c.y + Math.cos(b) * c.ry * r, c.z + Math.sin(b) * Math.sin(a) * c.rz * r);
      dummy.rotation.set(hash01(i * 7.1 + k) * Math.PI, hash01(i * 5.3 + k) * Math.PI, hash01(i * 3.7 + k) * Math.PI);
      dummy.scale.setScalar(c.card * (0.7 + hash01(i * 1.9 + k) * 0.6));
      dummy.updateMatrix();
      foliage.setMatrixAt(ci, dummy.matrix);
      // Leaves on top of a mass are lighter (sky-lit), underneath darker; plus a little hue drift.
      const v = 0.78 + 0.34 * (Math.cos(b) * 0.5 + 0.5) + (hash01(i * 2.3 + k * 1.7) - 0.5) * 0.18;
      const h = (hash01(i * 4.1 + k) - 0.5) * 0.08;
      foliage.setColorAt(ci++, leaf.setRGB(tr * v * (1 + h), tg * v, tb * v * (1 - h)));
    }
  });
  const trees = new Group();
  const trunkMesh = new Mesh(mergeGeometries(grove.bark) as BufferGeometry, world.trunk);
  const birchMesh = new Mesh(mergeGeometries(grove.pale) as BufferGeometry, world.birch);
  trunkMesh.castShadow = birchMesh.castShadow = true;
  trees.add(trunkMesh, birchMesh, foliage);
  scene.add(trees);

  const water = new Reflector(new PlaneGeometry(px1 - px0, pz1 - pz0), {
    textureWidth: opts.reflectionSize ?? 1024,
    textureHeight: opts.reflectionSize ?? 1024,
    color: new Color("#b8c4d6"),
    shader: {
      name: "CerionWater",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uDeep: { value: new Color("#080b14") } },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
    },
  });
  water.rotateX(-Math.PI / 2);
  water.position.set((px0 + px1) / 2, POOL_Y, (pz0 + pz1) / 2);
  scene.add(water);

  // Light spilling from the glazing onto the deck. Always in the scene (intensity 0 on the stage) so
  // the sweep never changes the light count and forces a shader recompile.
  const spill = [-15, -5, 5].map((x) => {
    const l = new PointLight(P.deckLight, 0, 14, 2);
    l.position.set(x, 2.2, GLASS[5] + 1.6);
    scene.add(l);
    return l;
  });
  // Warm light inside: two over the ground floor, one in the bedroom lantern.
  const interior = ([[-12, 3.3, -1, 18], [4, 3.3, -1, 18], [-6, 7.1, 14, 9]] as const).map(([x, y, z, range]) => {
    const l = new PointLight(P.deckLight, 0, range, 2);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  });

  // Ambient occlusion sees only the solid building and the ground: foliage cards would occlude as
  // squares (the AO pass ignores alpha cut-outs) and the sky has no depth worth shading.
  const aoScene = new Scene();
  scene.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || o === sky || o === water || (o as InstancedMesh).isInstancedMesh || o.parent === trees || o.parent === hills) return;
    // Glass is skipped too, so the rooms behind it are what gets shaded.
    if ((mesh.material as MeshStandardMaterial).transparent) return;
    const copy = new Mesh(mesh.geometry, mesh.material);
    copy.matrixAutoUpdate = false;
    o.updateMatrixWorld();
    copy.matrix.copy(o.matrixWorld);
    aoScene.add(copy);
  });

  // ── Linework: every edge of the model in one geometry, ordered so a growing draw range sketches
  //    the building from the ground up, left to right — like a pen. ────────────────────────────────
  const segs: number[][] = [];
  for (const g of edgeSources) {
    const e = new EdgesGeometry(g, 20);
    const a = e.getAttribute("position");
    for (let i = 0; i < a.count; i += 2) segs.push([a.getX(i), a.getY(i), a.getZ(i), a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1)]);
    e.dispose();
  }
  const key = (s: number[]) => Math.min(s[1], s[4]) * 4 + (Math.min(s[0], s[3]) + 60) * 0.05;
  segs.sort((a, b) => key(a) - key(b));
  const lineGeo = new BufferGeometry();
  lineGeo.setAttribute("position", new Float32BufferAttribute(segs.flat(), 3));
  const lineCount = segs.length * 2;
  const lineMat = new LineBasicMaterial({ color: P.line.clone(), transparent: true, opacity: 1, depthWrite: false });
  const lines = new LineSegments(lineGeo, lineMat);
  scene.add(lines);

  // ── Look ───────────────────────────────────────────────────────────────────────────────────────
  const tmp = new Color();
  let camDist = 70;
  function apply(look: HeroLook, w: 0 | 1) {
    const mo = MOODS[mood];
    const m = w ? 1 : look.materials;
    riser.constant = w ? BUILDING_TOP + 1 : -0.6 + (BUILDING_TOP + 1.6) * look.solid;
    const solid = w ? 1 : look.solid;

    for (const k of Object.keys(M) as (keyof typeof M)[]) M[k].color.copy(P.clay).lerp(k === "cladding" && cladding ? cladding : FINISH[k], m);
    surface.value = m;
    // Clay models are matte; finishes get their own roughness from the maps.
    for (const k of ["concrete", "deck", "core", "cladding", "floor"] as const) M[k].roughness = 1;
    M.glass.roughness = 0.9 - 0.86 * m;
    M.glass.metalness = w ? 0.1 : 0.4 * m;
    M.glass.opacity = 1 - (w ? 0.72 : 0.35 * m);
    const glow = w ? Math.min(1, mo.interior) : 0;
    // Bright enough to glow through the glass from afar, not so bright the furniture drowns in it.
    rooms.color.copy(P.roomOff).lerp(P.roomOn, glow).multiplyScalar(w ? 1.8 * Math.max(1, mo.interior) : 1);
    ceiling.color.copy(P.roomOff).lerp(tmp.copy(P.roomOn).multiplyScalar(0.95), glow);
    lamps.color.copy(P.roomOff).lerp(tmp.copy(P.roomOn).multiplyScalar(9), glow);
    fire.color.copy(P.roomOff).lerp(tmp.copy(P.fire).multiplyScalar(4), glow);
    garden.color.copy(P.roomOff).lerp(tmp.copy(P.roomOn).multiplyScalar(2.2), glow);
    interior.forEach((l, i) => (l.intensity = w ? (i === 2 ? 30 : 75) * mo.interior : 0));
    scene.traverse((o) => {
      if ((o as Mesh).userData?.interior) o.visible = solid > 0.02 && m > 0.05;
    });
    glassMesh.visible = lanternGlass.visible = solid > 0.02;

    // Lines: the drawing, fading back as the surfaces take over.
    lines.visible = !w && look.lines > 0.001 && look.lineOpacity > 0.001;
    lineGeo.setDrawRange(0, Math.floor((look.lines * lineCount) / 2) * 2);
    lineMat.opacity = look.lineOpacity;

    // World: the dark stage, or the finished dusk render.
    hills.visible = trees.visible = water.visible = site.visible = !!w;
    skyMat.uniforms.uWorld.value = w;
    world.ground.color.set(w ? mo.land.grass : P.stageFloor);
    world.hill.color.set(mo.land.hill);
    world.foliage.color.set(mo.land.canopy);
    if (!!world.ground.map !== !!w) {
      world.ground.map = w ? maps.grass.map : null;
      world.ground.needsUpdate = true;
    }
    fog.color.copy(w ? tmp.set(mo.fog) : P.stage);
    // Fog scales with the camera distance, so the building reads the same on a phone (where the
    // camera stands further back) as on a wide screen.
    fog.near = w ? camDist * 0.35 : camDist + 25;
    fog.far = w ? 1100 + camDist * 3 : camDist * 2.6 + 130;
    scene.environment = w ? skyEnv(mood) : studioEnv;
    const ibl = w ? mo.ibl : 0.35;
    for (const x of Object.values(M)) x.envMapIntensity = ibl;
    for (const l of spill) l.intensity = w ? 55 * mo.interior : 0;

    // Studio key from the right (the left façade falls into shade, the model reads as form). Dusk:
    // the sun has just set behind-left — a faint warm rim, cool skylight, warm light from inside.
    if (w) {
      sun.position.copy(mo.sunDir).multiplyScalar(300);
      sun.position.y = Math.max(40, sun.position.y);
    }
    else {
      const el = (42 * Math.PI) / 180;
      const az = (38 * Math.PI) / 180;
      sun.position.set(Math.sin(az) * Math.cos(el) * 300, Math.sin(el) * 300, Math.cos(az) * Math.cos(el) * 300);
    }
    sun.target.position.set(0, 2, 2);
    sun.color.set(w ? mo.sun.color : "#ffffff");
    sun.intensity = w ? mo.sun.intensity : 2.4;
    hemi.color.set(w ? mo.hemi.sky : "#ffffff");
    hemi.groundColor.set(w ? mo.hemi.ground : "#2a2c30");
    hemi.intensity = w ? mo.hemi.intensity : 0.35;
    renderer.toneMappingExposure = w ? mo.exposure : 1.0;
  }

  return {
    scene,
    aoScene,
    camera,
    apply,
    setMood(next) {
      if (next === mood) return;
      mood = next;
      const spec = MOODS[next];
      const u = skyMat.uniforms;
      (u.uTop.value as Color).set(spec.sky.top);
      (u.uMid.value as Color).set(spec.sky.mid);
      (u.uHorizon.value as Color).set(spec.sky.horizon);
      (u.uBelow.value as Color).set(spec.sky.below);
      (u.uGlow.value as Color).set(spec.sky.glow);
      (u.uSun.value as Vector3).copy(spec.sunDir);
    },
    setCladding(color) {
      cladding = color ? new Color(color) : null;
    },
    setCamera(c, aspect) {
      camera.position.set(...c.position);
      camera.fov = c.fov;
      camera.aspect = aspect;
      // A lens shift moves the picture without turning the camera, so the building's perspective
      // doesn't change as the headline makes room for it.
      if (c.shiftY) camera.setViewOffset(1000 * aspect, 1000, 0, -c.shiftY * 1000, 1000 * aspect, 1000);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      camera.lookAt(new Vector3(...c.target));
      camDist = camera.position.distanceTo(new Vector3(...c.target));
      sky.position.copy(camera.position);
    },
    dispose() {
      scene.traverse((o) => {
        const mesh = o as Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as { dispose?: () => void } | undefined;
        mat?.dispose?.();
      });
      for (const m of Object.values(maps)) {
        m.map.dispose();
        m.roughnessMap.dispose();
      }
      world.foliage.map?.dispose();
      studioEnv.dispose();
      for (const t of skyEnvs.values()) t.dispose();
      pmrem.dispose();
      water.dispose();
    },
  };
}
