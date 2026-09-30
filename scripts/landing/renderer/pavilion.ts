// Offline-only: the architecture shown *inside* the product on the landing page. Rendered to
// stills by scripts/landing/render-stills.mjs; never shipped to the browser at runtime.
//
// A pavilion by a reflecting pool: a long glass ground floor under a thin, deep roof; a timber-clad
// upper volume cantilevering out over the water; a stone core; stepping stones; tree silhouettes and
// hills in the haze. Every still shares one camera, because that is the product's promise: bring a
// sketch or a massing model and the render comes back from exactly the same viewpoint.
import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  CylinderGeometry,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { Reflector } from "three/addons/objects/Reflector.js";

export type Mode = "sketch" | "massing" | "render";
export type Time = "day" | "dusk" | "twilight" | "overcast";

export interface RenderLook {
  mode: Mode;
  time: Time;
  /** Upper volume cladding. */
  cladding: "timber" | "charred";
  /** 0..1 interior light (dusk/twilight). */
  glow: number;
  /** -1..1 colour-temperature shift (candidate variations). */
  cool: number;
}

export interface CameraSpec {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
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
  const raw = new IcosahedronGeometry(r, 4);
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

// ── Dimensions (metres). x along the pavilion, z toward the camera, y up. ───────────────────────
const DECK: B = [-27, 26, 0, 0.5, -11, 8];
const GLASS: B = [-20, 14, 0.5, 4.1, -7, 5];
const ROOF: B = [-24, 17.5, 4.1, 4.42, -10, 8.2];
const CORE: B = [14, 20.5, 0.5, 4.1, -7.5, 5];
const UPPER: B = [-11.5, -0.5, 4.42, 7.9, -8, 16];
const UPPER_ROOF: B = [-11.9, -0.1, 7.9, 8.15, -8.4, 16.4];
const POOL_Y = 0.22;
const POOL: [number, number, number, number] = [-34, 40, 8, 60]; // x0, x1, z0, z1 (runs under the camera)

export interface Pavilion {
  scene: Scene;
  camera: PerspectiveCamera;
  apply(look: RenderLook): void;
  setCamera(c: CameraSpec, aspect: number): void;
  /** Screen-space bounds (0..1) of the upper volume and its reflection — the masked-edit region. */
  upperMaskRect(): { x0: number; y0: number; x1: number; y1: number };
  dispose(): void;
}

// ── Palette ──────────────────────────────────────────────────────────────────────────────────────
const P = {
  concrete: new Color("#e6e2db"),
  deck: new Color("#cdc5b8"),
  coreStone: new Color("#8f857a"),
  timber: new Color("#8d5b34"),
  charred: new Color("#1f1c1a"),
  glass: new Color("#0d171c"),
  mullion: new Color("#1c1f22"),
  floor: new Color("#a88964"),
  furniture: new Color("#2a2622"),
  grassDay: new Color("#56603f"),
  grassDusk: new Color("#262b20"),
  hill: new Color("#71808b"),
  canopyDay: new Color("#3e4b31"),
  canopyDusk: new Color("#1d2419"),
  trunk: new Color("#3a3029"),
  clay: new Color("#e3e0db"),
  paper: new Color("#f4f1ec"),
  ink: new Color("#2b2d30"),
  viewportTop: new Color("#bcc9d6"),
  viewportHorizon: new Color("#eef0f2"),
  viewportGround: new Color("#d9dcd6"),
  waterClay: new Color("#c7d1d6"),
};

interface TimeSpec {
  skyTop: Color;
  skyHorizon: Color;
  skyBelow: Color;
  spread: number;
  sunColor: Color;
  sunIntensity: number;
  sunEl: number;
  sunAz: number;
  hemiSky: Color;
  hemiGround: Color;
  hemiIntensity: number;
  exposure: number;
  ibl: number;
  glassOpacity: number;
  roomLight: number;
  fog: [Color, number, number];
}

const TIMES: Record<Time, TimeSpec> = {
  day: {
    skyTop: new Color("#3f78bd"), skyHorizon: new Color("#d8e3ec"), skyBelow: new Color("#7c8a74"), spread: 0.38,
    sunColor: new Color("#fff2de"), sunIntensity: 3.2, sunEl: 46, sunAz: 36,
    hemiSky: new Color("#d7e4f0"), hemiGround: new Color("#6b6250"), hemiIntensity: 0.7,
    exposure: 1.0, ibl: 0.8, glassOpacity: 0.72, roomLight: 0.18, fog: [new Color("#cfdbe5"), 90, 900],
  },
  dusk: {
    skyTop: new Color("#131a36"), skyHorizon: new Color("#ee8a52"), skyBelow: new Color("#2c2826"), spread: 0.2,
    sunColor: new Color("#ff9a5e"), sunIntensity: 1.35, sunEl: 5, sunAz: -62,
    hemiSky: new Color("#6f7fb4"), hemiGround: new Color("#3b302a"), hemiIntensity: 0.42,
    exposure: 1.1, ibl: 0.7, glassOpacity: 0.2, roomLight: 1.15, fog: [new Color("#a86e57"), 80, 820],
  },
  twilight: {
    skyTop: new Color("#0b1026"), skyHorizon: new Color("#5a5c86"), skyBelow: new Color("#1a1a20"), spread: 0.26,
    sunColor: new Color("#9aa6ff"), sunIntensity: 0.35, sunEl: 3, sunAz: -60,
    hemiSky: new Color("#4a5690"), hemiGround: new Color("#1f1c1c"), hemiIntensity: 0.35,
    exposure: 1.2, ibl: 0.6, glassOpacity: 0.16, roomLight: 1.25, fog: [new Color("#3b3f5e"), 70, 700],
  },
  overcast: {
    skyTop: new Color("#9aa4ad"), skyHorizon: new Color("#dfe1e1"), skyBelow: new Color("#7a7f76"), spread: 0.5,
    sunColor: new Color("#ffffff"), sunIntensity: 0.6, sunEl: 60, sunAz: 10,
    hemiSky: new Color("#e6e9ec"), hemiGround: new Color("#7a766c"), hemiIntensity: 1.35,
    exposure: 1.02, ibl: 1.0, glassOpacity: 0.7, roomLight: 0.3, fog: [new Color("#d6dadc"), 60, 700],
  },
};

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uBelow; uniform float uSpread;
varying vec3 vDir;
void main() {
  float h = vDir.y;
  vec3 c = h > 0.0 ? mix(uHorizon, uTop, pow(smoothstep(0.0, uSpread, h), 0.7)) : mix(uHorizon, uBelow, smoothstep(0.0, -0.06, h));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function skyMaterial() {
  return new ShaderMaterial({
    uniforms: {
      uTop: { value: new Color() },
      uHorizon: { value: new Color() },
      uBelow: { value: new Color() },
      uSpread: { value: 0.4 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
}

export function buildPavilion(renderer: WebGLRenderer): Pavilion {
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1.6, 0.5, 4000);
  const pmrem = new PMREMGenerator(renderer);

  // Sky-matched environment maps, so glass and water reflect the sky they sit under.
  const envFor = (t: TimeSpec): Texture => {
    const s = new Scene();
    const m = skyMaterial();
    m.uniforms.uTop.value.copy(t.skyTop);
    m.uniforms.uHorizon.value.copy(t.skyHorizon);
    m.uniforms.uBelow.value.copy(t.skyBelow);
    m.uniforms.uSpread.value = t.spread;
    s.add(new Mesh(new SphereGeometry(10, 48, 24), m));
    const tex = pmrem.fromScene(s, 0).texture;
    m.dispose();
    return tex;
  };
  const envs = Object.fromEntries((Object.keys(TIMES) as Time[]).map((k) => [k, envFor(TIMES[k])])) as Record<Time, Texture>;

  // ── Lights, sky, fog ───────────────────────────────────────────────────────────────────────────
  const hemi = new HemisphereLight(0xffffff, 0x444444, 0.6);
  const sun = new DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 10, far: 500 });
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.03;
  scene.add(hemi, sun, sun.target);

  const skyMat = skyMaterial();
  const sky = new Mesh(new SphereGeometry(2500, 64, 32), skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  scene.fog = new Fog(0xffffff, 100, 900);

  // ── Materials ──────────────────────────────────────────────────────────────────────────────────
  const std = (color: Color, roughness = 0.85, metalness = 0) => new MeshStandardMaterial({ color: color.clone(), roughness, metalness });
  const M = {
    concrete: std(P.concrete, 0.72),
    deck: std(P.deck, 0.92),
    core: std(P.coreStone, 0.95),
    cladding: std(P.timber, 0.78),
    glass: new MeshStandardMaterial({ color: P.glass.clone(), roughness: 0.03, metalness: 0.55, transparent: true, opacity: 0.6 }),
    mullion: std(P.mullion, 0.4, 0.6),
    floor: std(P.floor, 0.6),
    furniture: std(P.furniture, 0.9),
    // Unlit and not tone-mapped: at dusk the lit rooms stay the warmest, brightest thing in frame.
    rooms: new MeshBasicMaterial({ color: new Color("#ffc27d"), toneMapped: false }),
    ceiling: new MeshBasicMaterial({ color: new Color("#ffc27d"), toneMapped: false }),
    ground: std(P.grassDay, 1),
    hill: std(P.hill, 1),
    canopy: std(P.canopyDay, 0.95),
    trunk: std(P.trunk, 1),
  };
  const clayMat = new MeshStandardMaterial({ color: P.clay.clone(), roughness: 0.9 });
  const paperMat = new MeshBasicMaterial({ color: P.paper.clone(), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

  // ── Build ──────────────────────────────────────────────────────────────────────────────────────
  type Part = { mesh: Mesh; mat: Material; edges?: boolean; sketch?: boolean; massing?: boolean };
  const parts: Part[] = [];
  const add = (geo: BufferGeometry, mat: Material, o: { cast?: boolean; receive?: boolean; edges?: boolean; sketch?: boolean; massing?: boolean } = {}) => {
    const mesh = new Mesh(geo, mat);
    mesh.castShadow = o.cast ?? true;
    mesh.receiveShadow = o.receive ?? true;
    scene.add(mesh);
    parts.push({ mesh, mat, edges: o.edges ?? true, sketch: o.sketch ?? true, massing: o.massing ?? true });
    return mesh;
  };

  const ground = add(new PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), M.ground, { cast: false, edges: false, sketch: false });
  ground.position.y = -0.02;

  // Hills in the haze.
  const hills = new Group();
  [[-520, -900, 420, 70], [-80, -1100, 520, 110], [420, -950, 460, 85], [860, -1200, 520, 120]].forEach(([x, z, r, h], i) => {
    const g = new SphereGeometry(1, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
    const m = new Mesh(g, M.hill);
    m.scale.set(r, h, r * 0.6);
    m.position.set(x, -2, z);
    m.rotation.y = i * 0.7;
    hills.add(m);
  });
  scene.add(hills);

  add(box(DECK), M.deck, { cast: false });
  // Pool coping: a stone edge around the water.
  const [px0, px1, pz0, pz1] = POOL;
  add(merged([[px0 - 0.6, px0, 0, 0.5, pz0, pz1], [px1, px1 + 0.6, 0, 0.5, pz0, pz1]]), M.deck, { cast: false });
  // Stepping stones across the pool — a leading line into the frame.
  const stones: B[] = [];
  for (let i = 0; i < 7; i++) {
    const z = pz0 + 1.6 + i * 3.4;
    const x = 5.5 + Math.sin(i * 0.9) * 1.2;
    stones.push([x - 1.1, x + 1.1, POOL_Y, 0.42, z - 0.8, z + 0.8]);
  }
  add(merged(stones), M.deck);

  // Ground floor: glass box with mullions, floor, lit back rooms, furniture silhouettes.
  add(box([GLASS[0], GLASS[1], 0.5, 0.62, GLASS[4], GLASS[5]]), M.floor, { edges: false, sketch: false, massing: false });
  const roomPanels: B[] = [];
  for (let x = GLASS[0] + 0.3; x < GLASS[1] - 1; x += 4.2) roomPanels.push([x, x + 3.9, 0.62, 3.9, GLASS[4] + 0.4, GLASS[4] + 0.6]);
  roomPanels.push([GLASS[0] + 0.4, GLASS[0] + 0.6, 0.62, 3.9, GLASS[4] + 0.5, GLASS[5] - 0.5]);
  add(merged(roomPanels), M.rooms, { cast: false, receive: false, edges: false, sketch: false, massing: false });
  // The ceiling catches the room light — through the glass it's what makes the box read as lit.
  add(box([GLASS[0] + 0.2, GLASS[1] - 0.2, 3.95, 4.05, GLASS[4] + 0.2, GLASS[5] - 0.2]), M.ceiling, { cast: false, receive: false, edges: false, sketch: false, massing: false });
  const furniture: B[] = [
    [-16, -11.5, 0.62, 1.35, -3.2, -1.2], [-6, -1.5, 0.62, 1.4, -2, 1], [3, 7.5, 0.62, 1.05, -4.5, -2.5], [9, 12.5, 0.62, 2.4, 0.5, 1.4],
  ];
  add(merged(furniture), M.furniture, { edges: false, sketch: false, massing: false });
  const glassMesh = add(box(GLASS), M.glass, { cast: false });
  glassMesh.renderOrder = 2;
  const mullions: B[] = [];
  for (let x = GLASS[0]; x <= GLASS[1] + 0.01; x += 2.125) {
    mullions.push([x - 0.05, x + 0.05, 0.5, 4.1, GLASS[5] - 0.05, GLASS[5] + 0.08]);
    mullions.push([x - 0.05, x + 0.05, 0.5, 4.1, GLASS[4] - 0.08, GLASS[4] + 0.05]);
  }
  for (let z = GLASS[4]; z <= GLASS[5] + 0.01; z += 2) mullions.push([GLASS[0] - 0.08, GLASS[0] + 0.05, 0.5, 4.1, z - 0.05, z + 0.05]);
  add(merged(mullions), M.mullion, { edges: true });

  add(box(ROOF), M.concrete);
  add(box(CORE), M.core);

  // Upper volume: a solid timber-clad body with a glazed "lantern" room at the pool end. The battens
  // run the full length, over the lantern's glass too, so at dusk the glow slips out between them.
  const [ux0, ux1, uy0, uy1, uz0, uz1] = UPPER;
  const lantern = uz1 - 4.2;
  add(box([ux0 + 0.12, ux1 - 0.12, uy0, uy1, uz0, lantern]), M.cladding);
  add(box([ux0 + 0.12, ux1 - 0.12, uy0, uy0 + 0.25, lantern, uz1]), M.concrete);
  const battens: B[] = [];
  for (let z = uz0 + 0.2; z < uz1 - 0.1; z += 0.42) {
    battens.push([ux0 - 0.05, ux0 + 0.12, uy0 + 0.05, uy1 - 0.05, z, z + 0.16]);
    battens.push([ux1 - 0.12, ux1 + 0.05, uy0 + 0.05, uy1 - 0.05, z, z + 0.16]);
  }
  add(merged(battens), M.cladding, { edges: true });
  const lanternGlass = add(
    merged([
      [ux0 + 0.3, ux1 - 0.3, uy0 + 0.25, uy1, uz1 - 0.1, uz1],
      [ux0 + 0.12, ux0 + 0.2, uy0 + 0.25, uy1, lantern, uz1],
      [ux1 - 0.2, ux1 - 0.12, uy0 + 0.25, uy1, lantern, uz1],
    ]),
    M.glass,
    { cast: false },
  );
  lanternGlass.renderOrder = 2;
  add(box([ux0 + 0.3, ux1 - 0.3, uy0 + 0.25, uy1 - 0.05, lantern, lantern + 0.15]), M.rooms, { cast: false, receive: false, edges: false, sketch: false, massing: false });
  add(box([ux0 + 0.3, ux1 - 0.3, uy1 - 0.2, uy1 - 0.1, lantern, uz1 - 0.2]), M.ceiling, { cast: false, receive: false, edges: false, sketch: false, massing: false });
  add(box([ux0 + 0.3, ux1 - 0.3, uy0 + 0.25, uy0 + 0.35, lantern, uz1 - 0.2]), M.floor, { edges: false, sketch: false, massing: false });
  add(box(UPPER_ROOF), M.concrete);

  // Garden wall, left.
  add(box([-44, -27, 0, 1.3, -4, -3.4]), M.core);

  // Trees behind and left of the house: silhouettes against the sky.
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
  add(mergeGeometries(trunks) as BufferGeometry, M.trunk, { edges: false, sketch: false, massing: false });
  add(mergeGeometries(canopies) as BufferGeometry, M.canopy, { edges: false, sketch: false, massing: false });

  // Water: a true planar reflection (offline, so the extra pass is free).
  const water = new Reflector(new PlaneGeometry(px1 - px0, pz1 - pz0), {
    textureWidth: 2048,
    textureHeight: 2048,
    color: new Color("#8a9ba0"),
  });
  water.rotateX(-Math.PI / 2);
  water.position.set((px0 + px1) / 2, POOL_Y, (pz0 + pz1) / 2);
  scene.add(water);
  const waterClay = new Mesh(new PlaneGeometry(px1 - px0, pz1 - pz0).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: P.waterClay.clone() }));
  waterClay.position.copy(water.position);
  scene.add(waterClay);

  // Edges for sketch / massing modes (hidden lines are removed by depth).
  const edgeMat = new LineBasicMaterial({ color: P.ink.clone(), transparent: true, opacity: 0.9 });
  const edgeLines: LineSegments[] = [];
  for (const p of parts) {
    if (!p.edges) continue;
    const l = new LineSegments(new EdgesGeometry(p.mesh.geometry, 20), edgeMat);
    scene.add(l);
    edgeLines.push(l);
  }
  const poolOutline = new LineSegments(
    new EdgesGeometry(new BoxGeometry(px1 - px0, 0.01, pz1 - pz0).translate((px0 + px1) / 2, POOL_Y, (pz0 + pz1) / 2)),
    edgeMat,
  );
  scene.add(poolOutline);
  edgeLines.push(poolOutline);

  // ── Look ───────────────────────────────────────────────────────────────────────────────────────
  function apply(look: RenderLook) {
    const t = TIMES[look.time];
    const render = look.mode === "render";

    for (const p of parts) {
      p.mesh.visible = render || (look.mode === "sketch" ? !!p.sketch : !!p.massing);
      p.mesh.material = render ? p.mat : look.mode === "sketch" ? paperMat : clayMat;
      p.mesh.castShadow = render || look.mode === "massing";
    }
    hills.visible = render;
    ground.visible = look.mode !== "sketch";
    water.visible = render;
    waterClay.visible = look.mode === "massing";
    for (const l of edgeLines) l.visible = !render;
    edgeMat.opacity = look.mode === "sketch" ? 0.85 : 0.5;

    // Sky / background.
    if (render) {
      skyMat.uniforms.uTop.value.copy(t.skyTop);
      skyMat.uniforms.uHorizon.value.copy(t.skyHorizon);
      skyMat.uniforms.uBelow.value.copy(t.skyBelow);
      skyMat.uniforms.uSpread.value = t.spread;
    } else if (look.mode === "massing") {
      skyMat.uniforms.uTop.value.copy(P.viewportTop);
      skyMat.uniforms.uHorizon.value.copy(P.viewportHorizon);
      skyMat.uniforms.uBelow.value.copy(P.viewportGround);
      skyMat.uniforms.uSpread.value = 0.6;
    } else {
      skyMat.uniforms.uTop.value.copy(P.paper);
      skyMat.uniforms.uHorizon.value.copy(P.paper);
      skyMat.uniforms.uBelow.value.copy(P.paper);
    }
    const fog = scene.fog as Fog;
    if (render) {
      fog.color.copy(t.fog[0]);
      fog.near = t.fog[1];
      fog.far = t.fog[2];
    } else {
      fog.color.copy(look.mode === "massing" ? P.viewportHorizon : P.paper);
      fog.near = 200;
      fog.far = 1600;
    }
    scene.environment = render ? envs[look.time] : envs.overcast;

    // Lights.
    const el = ((render ? t.sunEl : 50) * Math.PI) / 180;
    const az = ((render ? t.sunAz : 40) * Math.PI) / 180;
    sun.position.set(Math.sin(az) * Math.cos(el) * 300, Math.sin(el) * 300, Math.cos(az) * Math.cos(el) * 300);
    sun.target.position.set(0, 2, 2);
    sun.color.copy(render ? t.sunColor : new Color("#ffffff"));
    sun.intensity = render ? t.sunIntensity : 2.2;
    hemi.color.copy(render ? t.hemiSky : new Color("#ffffff"));
    hemi.groundColor.copy(render ? t.hemiGround : new Color("#9a9a94"));
    hemi.intensity = render ? t.hemiIntensity : 1.1;
    renderer.toneMappingExposure = render ? t.exposure : 1.0;

    // Materials that respond to time and to the edit.
    const warmShift = new Color("#ffc27d").lerp(new Color("#e6ecff"), Math.max(0, look.cool) * 0.6);
    M.rooms.color.copy(warmShift).multiplyScalar(t.roomLight * look.glow);
    M.ceiling.color.copy(warmShift).multiplyScalar(t.roomLight * look.glow * 0.55);
    M.glass.opacity = t.glassOpacity;
    M.cladding.color.copy(look.cladding === "charred" ? P.charred : P.timber);
    M.cladding.roughness = look.cladding === "charred" ? 0.95 : 0.78;
    const duskish = look.time === "dusk" || look.time === "twilight";
    M.ground.color.copy(duskish ? P.grassDusk : P.grassDay);
    M.canopy.color.copy(duskish ? P.canopyDusk : P.canopyDay);
    M.hill.color.copy(P.hill).lerp(t.fog[0], 0.35);
    for (const m of Object.values(M)) if (m instanceof MeshStandardMaterial) m.envMapIntensity = t.ibl;
    clayMat.envMapIntensity = 0.6;

    // Candidate variation: a cooler grade shifts the sky and sun a little.
    if (render && look.cool !== 0) {
      const c = look.cool;
      skyMat.uniforms.uHorizon.value.lerp(new Color("#b4a3c9"), Math.max(0, c) * 0.5);
      sun.color.lerp(new Color("#c7d2ff"), Math.max(0, c) * 0.5);
    }
  }

  const v = new Vector3();
  return {
    scene,
    camera,
    apply,
    setCamera(c, aspect) {
      camera.position.set(...c.position);
      camera.fov = c.fov;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      camera.lookAt(new Vector3(...c.target));
      sky.position.copy(camera.position);
    },
    upperMaskRect() {
      camera.updateMatrixWorld();
      const pts: Vector3[] = [];
      for (const x of [UPPER[0], UPPER[1]])
        for (const y of [UPPER[2], UPPER_ROOF[3]])
          for (const z of [UPPER[4], UPPER[5]]) {
            pts.push(new Vector3(x, y, z));
            pts.push(new Vector3(x, 2 * POOL_Y - y, z)); // its reflection in the pool
          }
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
      for (const p of pts) {
        v.copy(p).project(camera);
        const sx = (v.x + 1) / 2;
        const sy = (1 - v.y) / 2;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      const clampN = (n: number) => Math.max(0, Math.min(1, n));
      return { x0: clampN(x0), y0: clampN(y0), x1: clampN(x1), y1: clampN(y1) };
    },
    dispose() {
      Object.values(envs).forEach((e) => e.dispose());
      pmrem.dispose();
    },
  };
}
