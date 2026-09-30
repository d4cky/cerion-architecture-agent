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
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  LineBasicMaterial,
  MeshLambertMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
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
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { HeroLook } from "./story";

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

/** Smooth, lumpy canopy (welded so normals are smooth, not faceted). */
function canopy(r: number, seed: number): BufferGeometry {
  const raw = new IcosahedronGeometry(r, 3);
  raw.deleteAttribute("uv");
  raw.deleteAttribute("normal");
  const g = mergeVertices(raw);
  const p = g.getAttribute("position");
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + Math.sin(v.x * 1.1 + seed) * Math.sin(v.y * 1.3 + seed * 0.7) * Math.sin(v.z * 0.9 + seed * 1.3) * 0.18;
    v.multiplyScalar(n);
    p.setXYZ(i, v.x, v.y * 1.25, v.z);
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
  furniture: new Color("#2a2622"),
  grass: new Color("#2a3124"),
  hill: new Color("#1d2030"),
  canopy: new Color("#18201a"),
  trunk: new Color("#261f1a"),
  roomOff: new Color("#2a2826"),
  roomOn: new Color("#ffcf96"),
  skyTop: new Color("#0b1433"),
  skyMid: new Color("#34406f"),
  skyHorizon: new Color("#e3895c"),
  skyBelow: new Color("#1d1c22"),
  sunGlow: new Color("#ffb070"),
  fog: new Color("#4a4862"),
  deckLight: new Color("#ffb66e"),
};

// Low sun just below the horizon behind the building, left: the glow the whole dusk is lit from.
const SUN_DIR = new Vector3(-0.62, 0.05, -0.78).normalize();

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uBelow; uniform vec3 uStage; uniform vec3 uGlow; uniform vec3 uSun;
uniform float uWorld;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  // Three-stop dusk gradient, with a warm glow around the set sun.
  vec3 c = h > 0.0
    ? mix(mix(uHorizon, uMid, smoothstep(0.0, 0.07, h)), uTop, smoothstep(0.05, 0.4, h))
    : mix(uHorizon, uBelow, smoothstep(0.0, -0.05, h));
  float s = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
  c += uGlow * pow(s, 6.0) * (1.0 - smoothstep(0.0, 0.3, abs(h))) * 0.55;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  // The stage colour skips tone mapping so the backdrop matches the fogged floor exactly.
  gl_FragColor.rgb = mix(uStage, gl_FragColor.rgb, uWorld);
  #include <colorspace_fragment>
}`;

function skyMaterial(world: number) {
  return new ShaderMaterial({
    uniforms: {
      uTop: { value: P.skyTop.clone() },
      uMid: { value: P.skyMid.clone() },
      uHorizon: { value: P.skyHorizon.clone() },
      uBelow: { value: P.skyBelow.clone() },
      uStage: { value: P.stage.clone() },
      uGlow: { value: P.sunGlow.clone() },
      uSun: { value: SUN_DIR.clone() },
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
  camera: PerspectiveCamera;
  /** `world` 0 = the model on the dark stage (sketch / massing / materials), 1 = the finished render. */
  apply(look: HeroLook, world: 0 | 1): void;
  setCamera(c: CameraSpec, aspect: number): void;
  dispose(): void;
}

export function buildPavilion(renderer: WebGLRenderer, opts: { shadowSize?: number; reflectionSize?: number } = {}): Pavilion {
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.localClippingEnabled = true;

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 16 / 9, 0.5, 4000);
  const pmrem = new PMREMGenerator(renderer);
  const studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const duskEnv: Texture = (() => {
    const s = new Scene();
    const m = skyMaterial(1);
    s.add(new Mesh(new SphereGeometry(10, 48, 24), m));
    const tex = pmrem.fromScene(s, 0).texture;
    m.dispose();
    return tex;
  })();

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
  const M = {
    concrete: std(0.72),
    deck: std(0.92),
    core: std(0.95),
    cladding: std(0.78),
    glass: new MeshStandardMaterial({ color: P.clay.clone(), roughness: 0.9, metalness: 0, transparent: true, opacity: 1, clippingPlanes: clip }),
    mullion: std(0.4, 0.6),
    floor: std(0.6),
    furniture: std(0.9),
  };
  const FINISH: Record<keyof typeof M, Color> = {
    concrete: P.concrete,
    deck: P.deck,
    core: P.coreStone,
    cladding: P.timber,
    glass: P.glass,
    mullion: P.mullion,
    floor: P.floor,
    furniture: P.furniture,
  };
  // Unlit and not tone-mapped: at dusk the lit rooms stay the warmest, brightest thing in frame.
  // Vertex colours shade each room from a dim floor to a bright ceiling (see `lit` below).
  const rooms = new MeshBasicMaterial({ color: P.roomOff.clone(), toneMapped: false, clippingPlanes: clip, vertexColors: true });
  const ceiling = new MeshBasicMaterial({ color: P.roomOff.clone(), toneMapped: false, clippingPlanes: clip });
  const world = {
    // Lambert: no specular, so the stage floor stays matte black at grazing angles.
    ground: new MeshLambertMaterial({ color: P.stageFloor.clone() }),
    hill: new MeshStandardMaterial({ color: P.hill.clone(), roughness: 1 }),
    canopy: new MeshStandardMaterial({ color: P.canopy.clone(), roughness: 0.95 }),
    trunk: new MeshStandardMaterial({ color: P.trunk.clone(), roughness: 1 }),
  };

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
  // Two ranges at different depths, so the haze separates them (aerial perspective).
  [[-500, -560, 380, 20], [380, -640, 420, 26], [-300, -1000, 900, 58], [700, -1100, 800, 66]].forEach(([x, z, r, h], i) => {
    const m = new Mesh(new SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), world.hill);
    m.scale.set(r, h, r * 0.6);
    m.position.set(x, -2, z);
    m.rotation.y = i * 0.7;
    hills.add(m);
  });
  scene.add(hills);

  add(box(DECK), M.deck, { cast: false });
  const [px0, px1, pz0, pz1] = POOL;
  // Site elements (pool copings, a garden wall) belong to the finished world, not the drawing.
  const site = new Group();
  const coping = new Mesh(merged([[px0 - 0.6, px0, 0, 0.5, pz0, pz1], [px1, px1 + 0.6, 0, 0.5, pz0, pz1]]), M.deck);
  const wall = new Mesh(box([-44, -27, 0, 1.3, -4, -3.4]), M.core);
  coping.receiveShadow = wall.receiveShadow = wall.castShadow = true;
  site.add(coping, wall);
  scene.add(site);
  const stones: B[] = [];
  for (let i = 0; i < 7; i++) {
    const z = pz0 + 1.6 + i * 3.4;
    const x = 5.5 + Math.sin(i * 0.9) * 1.2;
    stones.push([x - 1.1, x + 1.1, POOL_Y, 0.42, z - 0.8, z + 0.8]);
  }
  add(merged(stones), M.deck);

  add(box([GLASS[0], GLASS[1], 0.5, 0.62, GLASS[4], GLASS[5]]), M.floor, { edges: false, interior: true });
  const roomPanels: B[] = [];
  for (let x = GLASS[0] + 0.3; x < GLASS[1] - 1; x += 4.2) roomPanels.push([x, x + 3.9, 0.62, 3.9, GLASS[4] + 0.4, GLASS[4] + 0.6]);
  roomPanels.push([GLASS[0] + 0.4, GLASS[0] + 0.6, 0.62, 3.9, GLASS[4] + 0.5, GLASS[5] - 0.5]);
  add(lit(merged(roomPanels), 0.62, 3.9), rooms, { cast: false, edges: false, interior: true });
  add(box([GLASS[0] + 0.2, GLASS[1] - 0.2, 3.95, 4.05, GLASS[4] + 0.2, GLASS[5] - 0.2]), ceiling, { cast: false, edges: false, interior: true });
  add(
    merged([[-16, -11.5, 0.62, 1.35, -3.2, -1.2], [-6, -1.5, 0.62, 1.4, -2, 1], [3, 7.5, 0.62, 1.05, -4.5, -2.5], [9, 12.5, 0.62, 2.4, 0.5, 1.4]]),
    M.furniture,
    { edges: false, interior: true },
  );
  const glassMesh = add(box(GLASS), M.glass, { cast: false });
  glassMesh.renderOrder = 2;
  const mullions: B[] = [];
  for (let x = GLASS[0]; x <= GLASS[1] + 0.01; x += 2.125) {
    mullions.push([x - 0.05, x + 0.05, 0.5, 4.1, GLASS[5] - 0.05, GLASS[5] + 0.08]);
    mullions.push([x - 0.05, x + 0.05, 0.5, 4.1, GLASS[4] - 0.08, GLASS[4] + 0.05]);
  }
  for (let z = GLASS[4]; z <= GLASS[5] + 0.01; z += 2) mullions.push([GLASS[0] - 0.08, GLASS[0] + 0.05, 0.5, 4.1, z - 0.05, z + 0.05]);
  add(merged(mullions), M.mullion);

  add(box(ROOF), M.concrete);
  add(box(CORE), M.core);

  // Upper volume: solid timber-clad body + glazed "lantern" at the pool end, battens over both.
  const [ux0, ux1, uy0, uy1, uz0, uz1] = UPPER;
  const lantern = uz1 - 4.2;
  add(box([ux0 + 0.12, ux1 - 0.12, uy0, uy1, uz0, lantern]), M.cladding);
  add(box([ux0 + 0.12, ux1 - 0.12, uy0, uy0 + 0.25, lantern, uz1]), M.concrete);
  const battens: B[] = [];
  for (let z = uz0 + 0.2; z < uz1 - 0.1; z += 0.42) {
    battens.push([ux0 - 0.05, ux0 + 0.12, uy0 + 0.05, uy1 - 0.05, z, z + 0.16]);
    battens.push([ux1 - 0.12, ux1 + 0.05, uy0 + 0.05, uy1 - 0.05, z, z + 0.16]);
  }
  add(merged(battens), M.cladding);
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
  add(box(UPPER_ROOF), M.concrete);

  // Trees: part of the world, not the model — they appear with the finished render.
  const treeDefs: [number, number, number][] = [
    [-38, -34, 0.8], [-27, -44, 0.95], [-14, -40, 0.75], [2, -50, 0.9], [18, -42, 0.8], [33, -52, 0.95], [-48, -14, 0.7], [46, -26, 0.75], [60, -40, 0.85],
  ];
  const trunks: BufferGeometry[] = [];
  const canopies: BufferGeometry[] = [];
  treeDefs.forEach(([x, z, s], i) => {
    const t = new CylinderGeometry(0.22 * s, 0.34 * s, 7 * s, 8);
    t.translate(x, 3.5 * s, z);
    trunks.push(t);
    for (let k = 0; k < 3; k++) {
      const c = canopy((2.8 + hash01(i * 7 + k) * 1.3) * s, i * 3 + k);
      c.translate(x + (hash01(i * 11 + k) - 0.5) * 3 * s, (7.5 + k * 1.6) * s, z + (hash01(i * 13 + k) - 0.5) * 3 * s);
      canopies.push(c);
    }
  });
  const trees = new Group();
  const trunkMesh = new Mesh(mergeGeometries(trunks) as BufferGeometry, world.trunk);
  const canopyMesh = new Mesh(mergeGeometries(canopies) as BufferGeometry, world.canopy);
  trunkMesh.castShadow = canopyMesh.castShadow = true;
  trees.add(trunkMesh, canopyMesh);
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
    const m = w ? 1 : look.materials;
    riser.constant = w ? BUILDING_TOP + 1 : -0.6 + (BUILDING_TOP + 1.6) * look.solid;
    const solid = w ? 1 : look.solid;

    for (const k of Object.keys(M) as (keyof typeof M)[]) M[k].color.copy(P.clay).lerp(FINISH[k], m);
    M.glass.roughness = 0.9 - 0.86 * m;
    M.glass.metalness = w ? 0.1 : 0.4 * m;
    M.glass.opacity = 1 - (w ? 0.72 : 0.35 * m);
    const glow = w ? 1 : 0;
    rooms.color.copy(P.roomOff).lerp(P.roomOn, glow).multiplyScalar(w ? 1.1 : 1);
    ceiling.color.copy(P.roomOff).lerp(tmp.copy(P.roomOn).multiplyScalar(0.55), glow);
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
    world.ground.color.copy(w ? P.grass : P.stageFloor);
    fog.color.copy(w ? P.fog : P.stage);
    // Fog scales with the camera distance, so the building reads the same on a phone (where the
    // camera stands further back) as on a wide screen.
    fog.near = w ? camDist * 0.35 : camDist + 25;
    fog.far = w ? 1100 + camDist * 3 : camDist * 2.6 + 130;
    scene.environment = w ? duskEnv : studioEnv;
    const ibl = w ? 0.9 : 0.35;
    for (const x of Object.values(M)) x.envMapIntensity = ibl;
    for (const l of spill) l.intensity = w ? 55 : 0;

    // Studio key from the right (the left façade falls into shade, the model reads as form). Dusk:
    // the sun has just set behind-left — a faint warm rim, cool skylight, warm light from inside.
    if (w) sun.position.copy(SUN_DIR).multiplyScalar(300).setY(40);
    else {
      const el = (42 * Math.PI) / 180;
      const az = (38 * Math.PI) / 180;
      sun.position.set(Math.sin(az) * Math.cos(el) * 300, Math.sin(el) * 300, Math.cos(az) * Math.cos(el) * 300);
    }
    sun.target.position.set(0, 2, 2);
    sun.color.set(w ? "#ffae78" : "#ffffff");
    sun.intensity = w ? 0.9 : 2.4;
    hemi.color.set(w ? "#7d8cc4" : "#ffffff");
    hemi.groundColor.set(w ? "#2a2522" : "#2a2c30");
    hemi.intensity = w ? 0.55 : 0.35;
    renderer.toneMappingExposure = w ? 1.05 : 1.0;
  }

  return {
    scene,
    camera,
    apply,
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
      studioEnv.dispose();
      duskEnv.dispose();
      pmrem.dispose();
      water.dispose();
    },
  };
}
