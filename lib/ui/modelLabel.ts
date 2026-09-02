/** Human-readable model names, resolved from the model registry by exact id. */
import { labelFor } from "@/lib/engine/models/registry";

/**
 * Display name for a model id.
 *
 * Exact-id lookup, never a substring match. Matching on substrings meant a new version
 * inherited the incumbent's name — `seedream/v5/pro/edit` rendered as "Seedream 4.5" — which
 * would merge two models under one label in the timeline, the viewport and the insights
 * rollups that aggregate on `model_used`, corrupting the very data used to judge the upgrade.
 *
 * Retired models keep their spec so historical rows stay correctly labelled.
 */
export function shortModelName(id: string | null | undefined): string {
  return labelFor(id);
}

export function resolutionLabel(resolution: string | null | undefined): string {
  if (resolution === "final") return "Final render";
  return "Draft";
}
