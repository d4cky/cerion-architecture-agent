"use client";

import type { RenderVersion } from "@/lib/db/types";

export function VersionTimeline({
  versions,
  currentId,
  onSelect,
}: {
  versions: RenderVersion[];
  currentId?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-xs text-neutral-500">Versions</p>
      <div className="flex flex-wrap gap-1">
        {versions.map((v, i) => (
          <button
            key={v.id}
            onClick={() => onSelect(v.id)}
            className={`rounded border px-2 py-1 text-xs ${
              v.id === currentId ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300"
            }`}
            title={v.feedback_text ?? "original"}
          >
            v{i}
            {v.status === "approved" ? " ✓" : ""}
          </button>
        ))}
      </div>
    </div>
  );
}
