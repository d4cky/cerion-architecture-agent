// Curated architectural-rendering knowledge base. Each entry maps a concept the user
// might mention to a richer, model-friendly phrase. Retrieval is keyword-based and
// fully deterministic so the same instruction always yields the same augmentation —
// the LLM enhancer then weaves these in, and the offline fallback appends them directly.

import type { InputType } from "@/lib/engine/types";

export interface KbEntry {
  /** Canonical concept name (also used for dedupe). */
  term: string;
  /** Words/phrases in a user instruction that should surface this entry. */
  keywords: string[];
  /** The phrase injected into the enhanced prompt. */
  prompt: string;
  category: KbCategory;
}

export type KbCategory = "lighting" | "material" | "camera" | "time" | "mood" | "weather";

export const KNOWLEDGE_BASE: KbEntry[] = [
  // Lighting
  { term: "golden hour", category: "lighting", keywords: ["golden hour", "sunset", "sunrise", "warm light", "dusk", "dawn"], prompt: "warm golden-hour sunlight with long soft shadows" },
  { term: "overcast", category: "lighting", keywords: ["overcast", "cloudy", "soft light", "diffuse"], prompt: "soft diffuse overcast lighting with gentle shadows" },
  { term: "night", category: "lighting", keywords: ["night", "nighttime", "evening", "after dark"], prompt: "nighttime scene with warm interior glow and ambient exterior lighting" },
  { term: "studio lighting", category: "lighting", keywords: ["studio", "product shot", "clean light"], prompt: "even studio lighting, neutral white balance" },

  // Materials
  { term: "concrete", category: "material", keywords: ["concrete", "brutalist", "raw concrete", "board-formed"], prompt: "board-formed exposed concrete with subtle surface texture" },
  { term: "timber", category: "material", keywords: ["wood", "timber", "oak", "walnut", "wooden"], prompt: "warm natural timber with visible grain" },
  { term: "glass", category: "material", keywords: ["glass", "glazing", "curtain wall", "floor-to-ceiling"], prompt: "clear floor-to-ceiling glazing with realistic reflections" },
  { term: "marble", category: "material", keywords: ["marble", "stone", "travertine"], prompt: "polished marble with fine natural veining" },
  { term: "brick", category: "material", keywords: ["brick", "masonry"], prompt: "textured exposed brick masonry" },

  // Camera / lens
  { term: "wide angle", category: "camera", keywords: ["wide angle", "wide-angle", "interior", "room"], prompt: "wide-angle architectural lens, corrected verticals, eye-level view" },
  { term: "aerial", category: "camera", keywords: ["aerial", "birds eye", "bird's eye", "drone", "top down"], prompt: "elevated aerial perspective" },
  { term: "telephoto", category: "camera", keywords: ["telephoto", "detail shot", "close up", "close-up"], prompt: "telephoto compression emphasising material detail" },

  // Time of day
  { term: "midday", category: "time", keywords: ["midday", "noon", "bright day", "daylight"], prompt: "bright midday daylight, clear sky" },
  { term: "blue hour", category: "time", keywords: ["blue hour", "twilight"], prompt: "twilight blue-hour ambience with illuminated interiors" },

  // Mood / style
  { term: "minimalist", category: "mood", keywords: ["minimal", "minimalist", "clean", "scandinavian"], prompt: "minimalist composition, restrained palette, uncluttered" },
  { term: "luxury", category: "mood", keywords: ["luxury", "luxurious", "high-end", "premium", "opulent"], prompt: "high-end luxurious finish, refined detailing" },
  { term: "cozy", category: "mood", keywords: ["cozy", "cosy", "warm", "inviting", "hygge"], prompt: "warm inviting atmosphere with soft textiles" },
  { term: "biophilic", category: "mood", keywords: ["plants", "greenery", "biophilic", "garden", "nature"], prompt: "biophilic greenery integrated naturally into the space" },

  // Weather
  { term: "rain", category: "weather", keywords: ["rain", "rainy", "wet", "storm"], prompt: "rain-wet surfaces with realistic reflections" },
  { term: "snow", category: "weather", keywords: ["snow", "snowy", "winter"], prompt: "fresh snow with cool winter light" },
  { term: "fog", category: "weather", keywords: ["fog", "foggy", "mist", "misty", "haze"], prompt: "soft atmospheric fog adding depth" },
];

// Safe, geometry-neutral quality boosters used by the offline fallback when the
// instruction matched no specific knowledge.
export const DEFAULT_QUALITY_BOOSTERS = [
  "photorealistic architectural rendering",
  "physically accurate lighting",
  "fine material detail",
];

/** Escape a keyword for safe use inside a RegExp. */
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Return the KB entries whose keywords appear (as whole words/phrases) in the
 * instruction. Deterministic: results follow KNOWLEDGE_BASE order, are deduped by
 * term, and capped. text_to_image and edits use the same vocabulary.
 */
export function retrieveKnowledge(
  instruction: string,
  opts: { inputKind?: InputType; max?: number } = {},
): KbEntry[] {
  const max = opts.max ?? 6;
  const text = (instruction ?? "").toLowerCase();
  if (!text.trim()) return [];

  const matched: KbEntry[] = [];
  for (const entry of KNOWLEDGE_BASE) {
    if (matched.length >= max) break;
    const hit = entry.keywords.some((kw) => {
      const k = kw.toLowerCase().trim();
      if (!k) return false;
      // Word-boundary match so "sun" doesn't fire on "sunday"; supports multi-word phrases.
      return new RegExp(`(^|[^a-z0-9])${escapeRegExp(k)}([^a-z0-9]|$)`, "i").test(text);
    });
    if (hit) matched.push(entry);
  }
  return matched;
}
