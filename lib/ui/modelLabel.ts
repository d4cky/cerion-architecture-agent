/** Human-readable model names — aligned with fal adapter ids stored in `model_used`. */

export function shortModelName(id: string | null | undefined): string {
  if (!id) return "";
  if (id.includes("seedream")) return "Seedream 4.5";
  if (id.includes("nano-banana-pro")) return "Nano Banana Pro";
  if (id.includes("ideogram")) return "Ideogram v2";
  // Spatial geometry engine + surgical fill — name by what they do, not the fal slug.
  if (id.includes("flux-control-lora-canny")) return "Structural Lines";
  if (id.includes("flux-control-lora-depth")) return "Structural Depth";
  if (id.includes("flux-lora-fill")) return "Surgical Fill";
  // Never surface path segments like "edit" or "v2" alone.
  if (id.includes("/")) return id.split("/").slice(-2).join(" ") || id;
  return id;
}

export function resolutionLabel(resolution: string | null | undefined): string {
  if (resolution === "final") return "Final render";
  return "Draft";
}
