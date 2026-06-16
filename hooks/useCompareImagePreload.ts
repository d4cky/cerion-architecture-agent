"use client";

import { useEffect } from "react";

/** Warm the browser cache for the given image URLs so the compare viewer paints instantly. */
export function useCompareImagePreload(urls: string[]) {
  const key = urls.join("|");
  useEffect(() => {
    const imgs = urls
      .filter(Boolean)
      .map((u) => {
        const img = new Image();
        img.decoding = "async";
        img.src = u;
        return img;
      });
    return () => {
      imgs.forEach((img) => {
        img.src = "";
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}
