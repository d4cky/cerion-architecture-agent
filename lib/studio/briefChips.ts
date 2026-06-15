/**
 * Quick architectural "brief levers" — the finite set of things architects actually iterate on.
 * Clicking a chip appends its phrase to the prompt, so a brief can be assembled without typing
 * the same vocabulary every time.
 */
export interface BriefChipGroup {
  id: string;
  label: string;
  options: string[];
}

export const BRIEF_CHIP_GROUPS: BriefChipGroup[] = [
  {
    id: "material",
    label: "Material",
    options: ["exposed concrete", "natural oak", "brushed steel", "travertine", "blackened metal", "warm timber"],
  },
  {
    id: "light",
    label: "Light & time",
    options: ["golden hour", "soft overcast light", "dusk", "blue hour", "bright daylight", "night"],
  },
  {
    id: "context",
    label: "Context",
    options: ["biophilic greenery", "dense urban context", "coastal setting", "forest surroundings"],
  },
  {
    id: "camera",
    label: "Camera",
    options: ["eye-level view", "aerial axonometric", "worm's-eye view", "wide-angle interior", "twilight exterior"],
  },
];

/** Toggle a phrase in/out of the selected-brief list (case-insensitive de-dupe). */
export function toggleBriefPhrase(brief: string[], phrase: string): string[] {
  const p = phrase.trim();
  if (!p) return brief;
  const i = brief.findIndex((b) => b.toLowerCase() === p.toLowerCase());
  if (i >= 0) return brief.filter((_, idx) => idx !== i);
  return [...brief, p];
}

/** Add a custom keyword (no-op if blank or already present). */
export function addBriefKeyword(brief: string[], keyword: string): string[] {
  const k = keyword.trim();
  if (!k || brief.some((b) => b.toLowerCase() === k.toLowerCase())) return brief;
  return [...brief, k];
}

/** Merge another brief into one, de-duping case-insensitively. */
export function mergeBrief(brief: string[], extra: string[]): string[] {
  let out = brief;
  for (const e of extra) out = addBriefKeyword(out, e);
  return out;
}

/** Compose the final instruction: the subject prompt followed by the brief tags. */
export function composeBrief(prompt: string, brief: string[]): string {
  const base = prompt.trim();
  const tags = brief.map((s) => s.trim()).filter(Boolean);
  if (tags.length === 0) return base;
  if (!base) return tags.join(", ");
  const sep = /[,.;]\s*$/.test(base) ? " " : ", ";
  return `${base}${sep}${tags.join(", ")}`;
}
