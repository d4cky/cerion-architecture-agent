// The landing page's example project: one building revised the way a studio uses Cerion — light,
// view, material — replayed by the showcase, the "Try it" section, the feature lab and the auth
// screens. It belongs to no account: the images are illustrative renders of the page's own 3D model
// (scripts/landing/render-hero-stills.mjs --demo), shipped with the site in public/landing/demo, so
// nothing here depends on, or reveals, anyone's projects. Instructions, models, scores and credits
// are what the product records for a revision like each one (credits from the model registry).

export interface SessionRender {
  /** Image file stem in public/landing/demo. */
  id: string;
  /** Version number as the timeline shows it. */
  label: string;
  /** The version title, as the product would assign it. */
  title: string;
  /** The instruction. */
  prompt: string;
  /** The part of the prompt typed on screen (long prompts are excerpted, marked with …). */
  typed: string;
  modelLabel: string;
  /** null = no quality score recorded for this candidate. */
  qc: number | null;
  /** Credits the run took (0 = a plan-included tool). */
  credits: number;
  winner: boolean;
  /** Compare runs share a batch. */
  batch?: string;
  createdAt: string;
}

/** Shown wherever the example project appears, so no one mistakes it for a customer's work. */
export const EXAMPLE_NOTE = "Example project — illustrative renders of a sample building.";

const img = (id: string): { full: string; avif: string | null; thumb: string } => ({
  full: `/landing/demo/${id}.webp`,
  avif: `/landing/demo/${id}.avif`,
  thumb: `/landing/demo/${id}-thumb.webp`,
});
export type SessionImage = ReturnType<typeof img>;
export const imageFor = (r: Pick<SessionRender, "id">): SessionImage => img(r.id);

/** The building's linework from the renders' camera — what the structural models keep in place. */
export const LINEWORK = img("lines");

export const SESSION = {
  project: {
    title: "Lakeside Pavilion",
    workflow: "Render a massing model",
  },
  renders: [
    {
      id: "day",
      label: "v1",
      title: "Lakeside Pavilion",
      prompt:
        "Render this massing as a lakeside pavilion: a board-formed concrete base, vertical oak fins on the upper volume, full-height glazing, a reflecting pool with stepping stones. Clear midday light, eye level, corrected verticals.",
      typed: "Board-formed concrete base, vertical oak fins on the upper volume, full-height glazing. Clear midday light.",
      modelLabel: "Nano Banana Pro",
      qc: 0.93,
      credits: 15,
      winner: true,
      createdAt: "2026-09-14T09:12:00Z",
    },
    {
      id: "golden",
      label: "v2",
      title: "Golden Hour on the Lake",
      prompt:
        "Same building and camera at golden hour: a low warm sun from the west raking across the oak, the first lamps on inside, long shadows over the deck…",
      typed: "Golden hour — low warm sun raking across the oak, the first lamps on inside.",
      modelLabel: "Nano Banana Pro",
      qc: 0.96,
      credits: 15,
      winner: true,
      createdAt: "2026-09-14T09:31:00Z",
    },
    {
      id: "aerial",
      label: "v3",
      title: "Pavilion from Above",
      prompt: "A three-quarter aerial of the whole site — the pool, the stepping stones and the tree line — keeping the golden-hour light…",
      typed: "Three-quarter aerial of the whole site, keeping the golden-hour light.",
      modelLabel: "Nano Banana Pro",
      qc: 0.91,
      credits: 15,
      winner: true,
      batch: "aerial",
      createdAt: "2026-09-14T09:48:00Z",
    },
    {
      id: "aerial-overcast",
      label: "v3",
      title: "Pavilion from Above",
      prompt: "A three-quarter aerial of the whole site — the pool, the stepping stones and the tree line — keeping the golden-hour light…",
      typed: "",
      modelLabel: "Seedream 4.5",
      qc: 0.82,
      credits: 3,
      winner: false,
      batch: "aerial",
      createdAt: "2026-09-14T09:48:00Z",
    },
    {
      id: "dusk",
      label: "v4",
      title: "Pavilion at Dusk",
      prompt:
        "Back to eye level, at dusk: the sun just gone behind the ridge, a violet sky, every room lit and mirrored in the pool, the fire pit burning on the deck…",
      typed: "Eye level at dusk, every room lit and mirrored in the pool. The sun just gone behind the ridge.",
      modelLabel: "Seedream 4.5",
      qc: 0.94,
      credits: 3,
      winner: true,
      batch: "dusk",
      createdAt: "2026-09-14T10:05:00Z",
    },
    {
      id: "blue-hour",
      label: "v4",
      title: "Pavilion at Dusk",
      prompt:
        "Back to eye level, at dusk: the sun just gone behind the ridge, a violet sky, every room lit and mirrored in the pool, the fire pit burning on the deck…",
      typed: "",
      modelLabel: "Nano Banana Pro",
      qc: 0.9,
      credits: 15,
      winner: false,
      batch: "dusk",
      createdAt: "2026-09-14T10:05:00Z",
    },
    {
      id: "charred",
      label: "v1b",
      title: "Charred Timber Study",
      prompt: "Only the painted area: charred timber cladding instead of oak on the upper volume.",
      typed: "Charred timber cladding instead of oak.",
      modelLabel: "Surgical Fill",
      qc: 0.95,
      credits: 0,
      winner: true,
      createdAt: "2026-09-14T09:20:00Z",
    },
  ] satisfies SessionRender[],
} as const;

export const byId = (id: string): SessionRender => {
  const r = SESSION.renders.find((x) => x.id === id);
  if (!r) throw new Error(`unknown render ${id}`);
  return r;
};

export const V1 = SESSION.renders[0];
export const V2 = SESSION.renders[1];
export const V3 = SESSION.renders[2];
export const V4 = SESSION.renders[4];
/** The two candidates of the dusk compare run (winner first). */
export const DUSK_CANDIDATES = [SESSION.renders[4], SESSION.renders[5]];
/** A masked edit branched from v1: only the painted cladding changed. */
export const MASK_EDIT = SESSION.renders[6];
/** One entry per version in the timeline (compare runs show their winner). */
export const TIMELINE = [V1, V2, V3, V4];

/**
 * Surgical Fill's material options for v1's timber fins: each a render of the same building and
 * camera with only the cladding changed (render-hero-stills --demo).
 */
export const FILL_MATERIALS = [
  { id: "charred", label: "Charred timber" },
  { id: "clad-lime", label: "Lime render" },
  { id: "clad-corten", label: "Corten steel" },
] as const;

/** Where a cladding change touches the image: a 160×90 mask, and the same as an accent overlay. */
export const CLAD_REGION_URL = "/landing/demo/clad-region.png";
export const CLAD_CHANGES_URL = "/landing/demo/clad-changes.webp";

/**
 * The dusk version as a model that doesn't hold geometry returns it: same building, the camera
 * drifted, so the drawing's lines miss. Scored low on consistency and ranked last.
 */
export const DRIFT = { id: "drift", label: "Generic model", qc: 0.58 } as const;
/** The drifted render's lines that miss the drawing, in red on transparency. */
export const DRIFT_MAP_URL = "/landing/demo/drift-map.webp";
