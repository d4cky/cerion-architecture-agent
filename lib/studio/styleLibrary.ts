import type { AspectRatio, SeedreamImageSize } from "@/lib/engine/types";

/**
 * A reusable "style" — a generation preset (output framing, geometry lock and the model(s)
 * to run), NOT prompt text. Saved locally so an architect can capture a setup once and
 * re-apply it to any generator in any project. The prompt/brief stays in the generator.
 */
export interface SavedStyle {
  id: string;
  name: string;
  /** Optional note describing what the style is for (metadata, not sent to the model). */
  description?: string;
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
  geometryLock: boolean;
  /** Render quality preference applied when the style runs. */
  resolution?: "draft" | "final";
  /** Model adapter ids this style runs (one = single, several = compare). Empty = leave as-is. */
  modelIds?: string[];
  /** Reference image thumbnails (data URLs) — furniture, structures, materials the style implies. */
  references?: string[];
  /** Required elements the style must contain (e.g. furniture + dimensions). */
  specs?: StyleSpec[];
  /** @deprecated styles no longer carry prompt/brief text — kept so old records still parse. */
  brief?: string[];
  /** @deprecated see `brief`. */
  note?: string;
}

export interface StyleSpec {
  item: string;
  detail: string;
}

export function styleModels(style: SavedStyle): string[] {
  return style.modelIds ?? [];
}

const STORAGE_KEY = "architect.savedStyles.v1";

// ── Pure reducers (unit-tested) ──────────────────────────────────────────────
/** Add a style, replacing any existing one with the same name (case-insensitive). Newest first. */
export function addStyle(list: SavedStyle[], style: SavedStyle): SavedStyle[] {
  const without = list.filter((s) => s.name.trim().toLowerCase() !== style.name.trim().toLowerCase());
  return [style, ...without];
}

export function removeStyle(list: SavedStyle[], id: string): SavedStyle[] {
  return list.filter((s) => s.id !== id);
}

/** Patch a style in place (for editing name/note/framing/geometry). */
export function updateStyle(list: SavedStyle[], id: string, patch: Partial<Omit<SavedStyle, "id">>): SavedStyle[] {
  return list.map((s) => (s.id === id ? { ...s, ...patch } : s));
}

// ── localStorage I/O (thin, SSR-safe) ────────────────────────────────────────
export function loadStyles(): SavedStyle[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as SavedStyle[]) : [];
  } catch {
    return [];
  }
}

export function persistStyles(list: SavedStyle[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // storage full / disabled — styles simply won't persist this session.
  }
}
