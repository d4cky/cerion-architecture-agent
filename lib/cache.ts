import type { RenderVersion } from "@/lib/db/types";

export function normalizeInstruction(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

export function findCachedVersion(opts: {
  parentId: string | undefined;
  instruction: string;
  resolution?: RenderVersion["resolution"];
  versions: RenderVersion[];
  referenceImageUrls?: string[];
}): RenderVersion | null {
  // Reference-image edits aren't reproducible from instruction text — the version row
  // doesn't record which images were attached — so never reuse a cached render for them.
  if (opts.referenceImageUrls && opts.referenceImageUrls.length > 0) return null;
  const norm = normalizeInstruction(opts.instruction);
  return (
    opts.versions.find(
      (v) =>
        v.parent_id === (opts.parentId ?? null) &&
        v.feedback_text != null &&
        normalizeInstruction(v.feedback_text) === norm &&
        (opts.resolution ? v.resolution === opts.resolution : true) &&
        (v.status === "ready" || v.status === "approved"),
    ) ?? null
  );
}
