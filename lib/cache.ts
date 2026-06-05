import type { RenderVersion } from "@/lib/db/types";

export function normalizeInstruction(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

export function findCachedVersion(opts: {
  parentId: string | undefined;
  instruction: string;
  resolution?: RenderVersion["resolution"];
  versions: RenderVersion[];
}): RenderVersion | null {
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
