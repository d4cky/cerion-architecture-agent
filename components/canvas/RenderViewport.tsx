"use client";

import type { RenderVersion } from "@/lib/db/types";
import type { LoopStatus } from "@/hooks/useGenerateLoop";

// Functional layout only — hand to Cursor for visual polish (Phase 7).
export function RenderViewport({
  current,
  status,
}: {
  current?: RenderVersion;
  status: LoopStatus;
}) {
  return (
    <div className="relative flex aspect-[4/3] w-full items-center justify-center rounded-lg border border-neutral-200 bg-neutral-100">
      {current?.signedUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={current.signedUrl} alt="current render" className="h-full w-full rounded-lg object-contain" />
      ) : (
        <span className="text-sm text-neutral-500">No render yet</span>
      )}
      {status === "generating" && (
        <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-white/60 text-sm">
          Generating… (~10–15s)
        </div>
      )}
    </div>
  );
}
