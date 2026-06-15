import type { AspectRatio, SeedreamImageSize } from "@/lib/engine/types";

/**
 * A reusable "style" — the framing + treatment a render should adopt. Saved locally so an
 * architect can capture a look once and re-apply it to any generator.
 */
export interface SavedStyle {
  id: string;
  name: string;
  aspectRatio: AspectRatio;
  seedreamSize: SeedreamImageSize;
  geometryLock: boolean;
  /** Brief tags applied with the style (materials, lighting, camera, custom keywords…). */
  brief?: string[];
  /** @deprecated superseded by `brief` — older saved styles may still carry this. */
  note?: string;
}

/** A style's brief tags, migrating the legacy single `note` field. */
export function styleBrief(style: SavedStyle): string[] {
  if (style.brief && style.brief.length > 0) return style.brief;
  return style.note ? [style.note] : [];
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
