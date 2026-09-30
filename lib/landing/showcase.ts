// The product demo as data: scroll progress p ∈ [0, 1] through the demo section → the complete state
// of the studio replica — which chapter is showing, what's typed in the prompt, which render is
// resolving in the viewport, where the cursors are and whether they're clicking, what the credit
// meter reads and what the client has said. Pure (no DOM) so the choreography is tested and every screen size and reduced motion show
// the same story.
import { DUSK_CANDIDATES, SESSION, V1, V2, V4 } from "@/lib/landing/session";

const SESSION_TITLE = SESSION.project.title;

export type ChapterId = "brief" | "generate" | "revise" | "compare" | "versions" | "review";

export interface Chapter {
  id: ChapterId;
  start: number;
  end: number;
  eyebrow: string;
  title: string;
  body: string;
}

export const CHAPTERS: readonly Chapter[] = [
  {
    id: "brief",
    start: 0,
    end: 0.15,
    eyebrow: "01 · Start anywhere",
    title: "Bring a sketch, a massing model, a render — or just a brief.",
    body: "Pick the workflow you’re in. Each routes to different models and keeps different things fixed.",
  },
  {
    id: "generate",
    start: 0.15,
    end: 0.32,
    eyebrow: "02 · Generate",
    title: "A render in the time it takes to read this.",
    body: "Every result is graded by an automatic quality check before it reaches you.",
  },
  {
    id: "revise",
    start: 0.32,
    end: 0.5,
    eyebrow: "03 · Revise in words",
    title: "Change the material, the light, the season. Not the building.",
    body: "Describe the change. Cerion edits the last version instead of starting over.",
  },
  {
    id: "compare",
    start: 0.5,
    end: 0.68,
    eyebrow: "04 · Compare models",
    title: "Run two models at once. Keep the better one.",
    body: "Side by side, scored, one click to promote the winner. Both stay in the history.",
  },
  {
    id: "versions",
    start: 0.68,
    end: 0.85,
    eyebrow: "05 · Every version kept",
    title: "Nothing is overwritten. Go back to any version, or compare two.",
    body: "Each revision branches from the one before it, titled for you.",
  },
  {
    id: "review",
    start: 0.85,
    end: 1,
    eyebrow: "06 · Review with your client",
    title: "Share one link. Your client comments on the render itself.",
    body: "Comments pin to the exact spot, and their sign-off is recorded on the version — no screenshots over email.",
  },
];

export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Piecewise-smooth interpolation through [progress, value] keys. */
export function track(keys: readonly (readonly [number, number])[], p: number): number {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, va] = keys[i];
    const [b, vb] = keys[i + 1];
    if (p <= b) return lerp(va, vb, smoothstep(a, b, p));
  }
  return keys[keys.length - 1][1];
}

export function chapterAt(p: number): { chapter: Chapter; index: number; local: number } {
  const x = clamp01(p);
  let index = CHAPTERS.findIndex((c) => x >= c.start && x < c.end);
  if (index < 0) index = CHAPTERS.length - 1;
  const chapter = CHAPTERS[index];
  return { chapter, index, local: clamp01((x - chapter.start) / (chapter.end - chapter.start)) };
}

// ── The replica's layout: where things are in the 1280×800 app window (cursor targets). ─────────
export const WINDOW = { width: 1280, height: 764 } as const;
// Kept in step with components/landing/studio/StudioReplica.tsx, which lays out to these numbers.
export const VIEWPORT = { x: 32, y: 183, w: 800, h: 450 } as const;
export const TARGETS = {
  workflowBrief: { x: 1150, y: 298 },
  prompt: { x: 1064, y: 397 },
  generate: { x: 1064, y: 519 },
  historyTab: { x: 1164, y: 135 },
  compareSlider: { x: VIEWPORT.x + VIEWPORT.w / 2, y: VIEWPORT.y + VIEWPORT.h / 2 },
  share: { x: 596, y: 147 },
  rest: { x: 1210, y: 724 },
} as const;

/** Where the client pins their comments, and their Approve button (in the viewport's review bar). */
export const REVIEW = {
  pins: [
    { x: VIEWPORT.x + VIEWPORT.w * 0.3, y: VIEWPORT.y + VIEWPORT.h * 0.8, text: "Could the deck go a shade lighter?" },
    { x: VIEWPORT.x + VIEWPORT.w * 0.56, y: VIEWPORT.y + VIEWPORT.h * 0.34, text: "This light is it. Let’s go with v4." },
  ],
  approve: { x: VIEWPORT.x + VIEWPORT.w - 62, y: VIEWPORT.y + VIEWPORT.h - 22 },
  client: "Mara · client",
} as const;

// ── Phones: follow the action ───────────────────────────────────────────────────────────────────
// The whole 1280-wide window on a 360-wide screen is unreadable, so small frames zoom into the part
// of the UI the step is about and pan as it moves — like a screen recording that follows the cursor.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The regions a step can be about, in replica coordinates (StudioReplica lays out to these). */
export const FOCUS = {
  aside: { x: 852, y: 106, w: 424, h: 512 },
  viewport: { x: 24, y: 175, w: 816, h: 466 },
  share: { x: 380, y: 106, w: 460, h: 300 },
} as const satisfies Record<string, Rect>;

/** Which region to show: the share popover, the render in progress or under review, or wherever the cursor works. */
export function focusFor(s: ShowcaseState): Rect {
  if (s.shareOpen) return FOCUS.share;
  if (s.client.visible || s.pins > 0) return FOCUS.viewport;
  const rendering = s.running || (s.nextId !== null && s.reveal < 1) || s.candidates > 0.001 || s.compare !== null;
  if (rendering) return FOCUS.viewport;
  if (s.cursor.visible && s.cursor.x >= FOCUS.aside.x - 24) return FOCUS.aside;
  return FOCUS.viewport;
}

/**
 * Scale and offset that fit `focus` in a frame of `frameW`×`frameH`, centred, without showing past
 * the window's edges where the window is bigger than the frame. The replica's transform (origin
 * top-left).
 */
export function fitFocus(focus: Rect, frameW: number, frameH: number): { scale: number; x: number; y: number } {
  const scale = Math.min(frameW / focus.w, frameH / focus.h);
  // Centre on the region; keep the window's edges outside the frame, or centre the window where it
  // is smaller than the frame.
  const place = (frame: number, size: number, from: number, span: number) => {
    const scaled = size * scale;
    if (scaled <= frame) return (frame - scaled) / 2;
    return Math.min(0, Math.max(frame - scaled, frame / 2 - (from + span / 2) * scale));
  };
  return { scale, x: place(frameW, WINDOW.width, focus.x, focus.w), y: place(frameH, WINDOW.height, focus.y, focus.h) };
}

export interface ShowcaseState {
  chapter: ChapterId;
  index: number;
  local: number;
  tab: "create" | "history";
  /** The workflow chip the brief chapter selects. */
  workflowSelected: boolean;
  typed: string;
  /** Show a blinking caret in the prompt. */
  caret: boolean;
  /** Render shown in the viewport underneath (null = empty project). */
  baseId: string | null;
  /** Render resolving over it, and how far (0..1, pixel passes). */
  nextId: string | null;
  reveal: number;
  running: boolean;
  runningModel: string | null;
  /** QC chip for the current render: undefined = hidden, null = unscored. */
  qc: number | null | undefined;
  previewTitle: string;
  /** How many versions the timeline lists. */
  versions: number;
  currentVersion: string | null;
  /** Compare-run cards: shown 0..1, winner promoted 0..1. */
  candidates: number;
  promote: number;
  /** Before/after slider in the viewport: null = off, else 0..1 (left = v1, right = v4). */
  compare: number | null;
  /** The header's credit meter: a Studio month of the example project. */
  creditsUsed: number;
  creditsLimit: number;
  /** The Share popover ("link copied"). */
  shareOpen: boolean;
  /** The review bar under the render, once it's shared. */
  shared: boolean;
  /** How many of REVIEW.pins the client has placed. */
  pins: number;
  /** The client signed the version off. */
  approved: boolean;
  cursor: Cursor;
  /** The client's cursor, labelled with their name. */
  client: Cursor;
}

export interface Cursor {
  x: number;
  y: number;
  visible: boolean;
  down: boolean;
}

export const DEMO_CREDITS = 600;

/** Cursor waypoints: [p, target]; moves smoothly between them. */
const CURSOR_PATH: readonly (readonly [number, { x: number; y: number }])[] = [
  [0.02, TARGETS.rest],
  [0.05, TARGETS.workflowBrief],
  [0.08, TARGETS.prompt],
  [0.15, TARGETS.prompt],
  [0.17, TARGETS.generate],
  [0.32, TARGETS.generate],
  [0.34, TARGETS.prompt],
  [0.39, TARGETS.prompt],
  [0.41, TARGETS.generate],
  [0.5, TARGETS.generate],
  [0.7, TARGETS.historyTab],
  [0.72, TARGETS.compareSlider],
  [0.85, TARGETS.compareSlider],
  [0.868, TARGETS.share],
  [0.9, TARGETS.share],
  [0.93, TARGETS.rest],
  [1, TARGETS.rest],
];

const CLICKS = [0.05, 0.17, 0.41, 0.7, 0.87];

/** The client arrives from the right edge of the render, pins two comments and approves. */
const CLIENT_PATH: readonly (readonly [number, { x: number; y: number }])[] = [
  [0.9, { x: VIEWPORT.x + VIEWPORT.w + 20, y: VIEWPORT.y + VIEWPORT.h * 0.6 }],
  [0.912, REVIEW.pins[0]],
  [0.93, REVIEW.pins[0]],
  [0.942, REVIEW.pins[1]],
  [0.957, REVIEW.pins[1]],
  [0.97, REVIEW.approve],
  [1, REVIEW.approve],
];
const CLIENT_CLICKS = [0.914, 0.944, 0.972];

function along(path: readonly (readonly [number, { x: number; y: number }])[], p: number): { x: number; y: number } {
  let i = 0;
  while (i < path.length - 2 && p > path[i + 1][0]) i++;
  const [a, ta] = path[i];
  const [b, tb] = path[i + 1];
  const t = smoothstep(a, b, p);
  return { x: lerp(ta.x, tb.x, t), y: lerp(ta.y, tb.y, t) };
}

function clientAt(p: number): Cursor {
  const { x, y } = along(CLIENT_PATH, p);
  return { x, y, visible: p >= 0.9 && p < 0.99, down: CLIENT_CLICKS.some((c) => Math.abs(p - c) < CLICK_WINDOW) };
}
const CLICK_WINDOW = 0.006;

function cursorAt(p: number): Cursor {
  const visible = p >= 0.02 && p < 0.99;
  const at = along(CURSOR_PATH, p);
  let x = at.x;
  const y = at.y;
  // During the compare sweep the cursor rides the slider handle.
  if (p >= 0.72 && p <= 0.85) x = VIEWPORT.x + VIEWPORT.w * (compareAt(p) ?? 0);
  const down = CLICKS.some((c) => Math.abs(p - c) < CLICK_WINDOW) || (p > 0.725 && p < 0.845);
  return { x, y, visible, down };
}

function typedPrefix(text: string, a: number, b: number, p: number): string {
  const n = Math.round(text.length * clamp01((p - a) / (b - a)));
  return text.slice(0, n);
}

function compareAt(p: number): number | null {
  if (p < 0.72 || p >= 0.85) return null;
  return track([[0.72, 0.85], [0.78, 0.12], [0.845, 0.5]], p);
}

export function showcaseAt(p: number): ShowcaseState {
  const x = clamp01(p);
  const { chapter, index, local } = chapterAt(x);

  // The viewport replays the project from empty: v1 from the brief, v2 revised from it, then the
  // compare run whose winner becomes the current version.
  let baseId: string | null = null;
  let nextId: string | null = null;
  let reveal = 0;
  let qc: number | null | undefined = undefined;
  let previewTitle: string = SESSION_TITLE;
  let versions = 0;
  let currentVersion: string | null = null;
  if (x >= 0.195) {
    nextId = V1.id;
    reveal = smoothstep(0.2, 0.28, x);
  }
  if (x >= 0.28) {
    baseId = V1.id;
    nextId = null;
    qc = V1.qc;
    previewTitle = V1.title;
    versions = 1;
    currentVersion = V1.id;
  }
  if (x >= 0.42) {
    nextId = V2.id;
    reveal = smoothstep(0.42, 0.47, x);
    qc = undefined;
  }
  if (x >= 0.47) {
    baseId = V2.id;
    nextId = null;
    qc = V2.qc;
    previewTitle = V2.title;
    versions = 2;
    currentVersion = V2.id;
  }
  if (x >= 0.61) {
    nextId = V4.id;
    reveal = smoothstep(0.61, 0.66, x);
  }
  if (x >= 0.66) {
    baseId = V4.id;
    nextId = null;
    qc = V4.qc;
    previewTitle = V4.title;
    versions = 4;
    currentVersion = V4.id;
  }

  const running = (x >= 0.17 && x < 0.24) || (x >= 0.41 && x < 0.44) || (x >= 0.5 && x < 0.55);
  const runningModel = running ? (x < 0.24 ? V1.modelLabel : x < 0.44 ? V2.modelLabel : DUSK_CANDIDATES.map((c) => c.modelLabel).join(" + ")) : null;

  // Credits are booked when a model call is accepted — the same moment the server reserves them.
  const creditsUsed =
    (x >= 0.17 ? V1.credits : 0) +
    (x >= 0.41 ? V2.credits : 0) +
    (x >= 0.5 ? DUSK_CANDIDATES.reduce((s, c) => s + c.credits, 0) : 0);

  let typed = "";
  if (x >= 0.065 && x < 0.32) typed = typedPrefix(V1.typed, 0.065, 0.14, x);
  if (x >= 0.32) typed = typedPrefix(V2.typed, 0.34, 0.39, x);
  if (x >= 0.5) typed = V4.typed;

  return {
    chapter: chapter.id,
    index,
    local,
    tab: x >= 0.7 ? "history" : "create",
    workflowSelected: x >= 0.05,
    typed,
    caret: (x >= 0.065 && x < 0.17) || (x >= 0.32 && x < 0.41),
    baseId,
    nextId,
    reveal,
    running,
    runningModel,
    qc,
    previewTitle,
    versions,
    currentVersion,
    candidates: track([[0.51, 0], [0.55, 1], [0.61, 1], [0.66, 0]], x),
    promote: smoothstep(0.59, 0.65, x),
    compare: compareAt(x),
    creditsUsed,
    creditsLimit: DEMO_CREDITS,
    shareOpen: x >= 0.87 && x < 0.905,
    shared: x >= 0.87,
    pins: x >= 0.944 ? 2 : x >= 0.914 ? 1 : 0,
    approved: x >= 0.972,
    cursor: cursorAt(x),
    client: clientAt(x),
  };
}
