"use client";

import { useMemo, useState } from "react";
import ImageLightbox, { type LightboxImage } from "@/components/canvas/ImageLightbox";
import type { SharedRender } from "@/app/api/share/[token]/route";

export default function ShareGallery({ renders, allowDownload }: { renders: SharedRender[]; allowDownload: boolean }) {
  const [index, setIndex] = useState<number | null>(null);

  const images: LightboxImage[] = useMemo(
    () => renders.map((r) => ({ url: r.signedUrl, title: r.title ?? "Render", filename: `${r.title ?? "render"}.png` })),
    [renders],
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {renders.map((r, i) => (
          <figure key={r.id} className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
            <button type="button" onClick={() => setIndex(i)} className="block w-full cursor-zoom-in">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r.signedUrl} alt={r.title ?? "Render"} className="w-full object-cover transition-transform duration-200 hover:scale-[1.01]" />
            </button>
            <figcaption className="flex items-center justify-between gap-2 p-4 text-sm">
              <span className="truncate font-medium text-neutral-800">{r.title ?? "Render"}</span>
              <span className="shrink-0 text-xs text-neutral-400">Click to zoom</span>
            </figcaption>
          </figure>
        ))}
      </div>

      {index != null && (
        <ImageLightbox
          images={images}
          index={index}
          onIndex={setIndex}
          onClose={() => setIndex(null)}
          allowDownload={allowDownload}
        />
      )}
    </>
  );
}
