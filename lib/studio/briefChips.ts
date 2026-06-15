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

/** Append a phrase to a prompt, idempotently (case-insensitive), with a sensible separator. */
export function appendBriefPhrase(prompt: string, phrase: string): string {
  const trimmed = prompt.trim();
  if (!trimmed) return phrase;
  if (trimmed.toLowerCase().includes(phrase.toLowerCase())) return trimmed;
  const sep = /[,.;]\s*$/.test(trimmed) ? " " : ", ";
  return `${trimmed}${sep}${phrase}`;
}
