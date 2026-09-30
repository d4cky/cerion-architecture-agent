// A real Cerion session, replayed on the landing page: one project from a real account (shown with
// the owner's consent), its actual prompts, models, QC scores, costs and version titles, exactly as
// the product recorded them. Images: see `img` below.
// Nothing here is invented; where the product recorded no QC score, the demo shows none.

export interface SessionRender {
  /** render_versions.id — also the image file stem. */
  id: string;
  /** Version number as the timeline shows it. */
  label: string;
  /** The AI-generated version title the product assigned. */
  title: string;
  /** The instruction as recorded (feedback_text). */
  prompt: string;
  /** The part of the prompt typed on screen (long prompts are excerpted, marked with …). */
  typed: string;
  model: string;
  modelLabel: string;
  /** null = the product recorded no QC score for this candidate. */
  qc: number | null;
  costUsd: number;
  winner: boolean;
  /** Compare runs share a batch. */
  batch?: string;
  createdAt: string;
}

/** Where the renders live in the product's storage (lib/storage.ts renderPath). */
export const RENDER_PREFIX = "e32bddde-8ecd-4a26-8077-83c0f4c0a949/ea84c054-59b4-42b6-ae98-0ab7da58833a";

// Normally the optimised copies in public/landing/real (scripts/landing/fetch-renders.mjs, which also
// writes its manifest.json). A build without them serves the same renders from the product's CDN
// through Next's image optimiser instead (next.config.ts decides) — never a stand-in image.
const CDN =
  process.env.NEXT_PUBLIC_LANDING_RENDERS === "cdn" ? (process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL ?? "").replace(/\/+$/, "") : "";
const optimised = (url: string, width: number) => `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;

const img = (id: string): { full: string; avif: string | null; thumb: string } =>
  CDN
    ? {
        full: optimised(`${CDN}/${RENDER_PREFIX}/${id}.png`, 1920),
        avif: null, // the optimiser negotiates AVIF/WebP itself
        thumb: optimised(`${CDN}/${RENDER_PREFIX}/${id}.png`, 384),
      }
    : {
        full: `/landing/real/${id}.webp`,
        avif: `/landing/real/${id}.avif`,
        thumb: `/landing/real/${id}-thumb.webp`,
      };
export type SessionImage = ReturnType<typeof img>;
export const imageFor = (r: Pick<SessionRender, "id">): SessionImage => img(r.id);

export const SESSION = {
  project: {
    title: "Concrete Minimalist Sanctuary",
    workflow: "Concept from a brief",
  },
  renders: [
    {
      id: "570058b3-8e9c-4993-97a0-1538659898e6",
      label: "v1",
      title: "Concrete Minimalist Sanctuary",
      prompt:
        "Modern minimalist house exterior, clean geometric concrete and glass facade, flat roof, surrounded by small green landscaping and a quiet concrete pathway. Bright daylight, minimalist architecture style, high-end architectural rendering, ultra-realistic",
      typed:
        "Modern minimalist house exterior, clean geometric concrete and glass facade, flat roof, surrounded by small green landscaping and a quiet concrete pathway. Bright daylight.",
      model: "fal-ai/nano-banana-pro",
      modelLabel: "Nano Banana Pro",
      qc: 0.93,
      costUsd: 0.234,
      winner: true,
      createdAt: "2026-08-17T06:01:53Z",
    },
    {
      id: "6a9d8595-d5db-48c0-8c1f-883ed7c26d50",
      label: "v2",
      title: "Nordic Concrete Oak Harmony",
      prompt:
        "Photorealistic eye-level architectural render of Swedish-style housing, showcasing a minimalist facade of exposed concrete contrasted with warm natural oak timber accents. The scene is bathed in the soft, glowing light of golden hour…",
      typed: "Exposed concrete contrasted with warm natural oak timber accents. Golden hour, biophilic greenery spilling from the balconies…",
      model: "fal-ai/nano-banana-pro/edit",
      modelLabel: "Nano Banana Pro",
      qc: 0.97,
      costUsd: 0.15,
      winner: true,
      createdAt: "2026-09-29T18:01:17Z",
    },
    {
      id: "944891d9-2aea-45a6-ab8c-48fbe1904ffd",
      label: "v3",
      title: "Concrete Oasis Aerial",
      prompt: "Direct top-down orthographic aerial view of the modern minimalist concrete house…",
      typed: "Top-down aerial view of the house — gravel paths, agave, ferns, lush landscaping.",
      model: "fal-ai/nano-banana-pro/edit",
      modelLabel: "Nano Banana Pro",
      qc: null,
      costUsd: 0.15,
      winner: true,
      batch: "aerial",
      createdAt: "2026-09-29T18:06:16Z",
    },
    {
      id: "56028ec9-a70c-455f-985b-e9bf3db4f330",
      label: "v3",
      title: "Concrete Oasis Aerial",
      prompt: "Direct top-down orthographic aerial view of the modern minimalist concrete house…",
      typed: "",
      model: "fal-ai/bytedance/seedream/v4.5/edit",
      modelLabel: "Seedream 4.5",
      qc: null,
      costUsd: 0.03,
      winner: false,
      batch: "aerial",
      createdAt: "2026-09-29T18:06:15Z",
    },
    {
      id: "a7471425-a20e-4d39-a534-ef75bb9071a3",
      label: "v4",
      title: "Concrete Oasis at Dusk",
      prompt:
        "Wide-angle eye-level architectural shot of a modern house defined by board-formed exposed concrete, nestled within lush, vibrant tropical landscaping. Captured at golden hour, the warm, low-angled sunlight rakes across the concrete surfaces…",
      typed: "Eye-level, board-formed concrete in lush tropical planting. Golden hour light raking across the concrete.",
      model: "fal-ai/bytedance/seedream/v4.5/edit",
      modelLabel: "Seedream 4.5",
      qc: 0.9,
      costUsd: 0.03,
      winner: true,
      batch: "dusk",
      createdAt: "2026-09-29T18:10:40Z",
    },
    {
      id: "62e09998-785f-4ccd-adb0-08f4177a7492",
      label: "v4",
      title: "Concrete Oasis at Dusk",
      prompt: "Wide-angle eye-level architectural shot of a modern house defined by board-formed exposed concrete…",
      typed: "",
      model: "fal-ai/nano-banana-pro/edit",
      modelLabel: "Nano Banana Pro",
      qc: null,
      costUsd: 0.15,
      winner: false,
      batch: "dusk",
      createdAt: "2026-09-29T18:10:40Z",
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
/** One entry per version in the timeline (compare runs show their winner). */
export const TIMELINE = [V1, V2, V3, V4];
