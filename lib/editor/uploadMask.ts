"use client";

import { uploadImageToStorage } from "@/lib/storage/uploadClient";

/** Decode a PNG data URL into a Blob (browser only). */
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(header)?.[1] ?? "image/png";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Upload a client-painted mask (a PNG data URL) to our storage and return its CDN URL, which the
 * masked-fill model reads as its mask. Models can't read a data: URL, and our CDN is the only
 * host the engine gateway accepts image URLs from.
 */
export async function uploadMask(maskDataUrl: string): Promise<string> {
  const blob = dataUrlToBlob(maskDataUrl);
  const file = new File([blob], "mask.png", { type: "image/png" });
  return (await uploadImageToStorage(file)).url;
}
