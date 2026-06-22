"use client";

import { fal } from "@/lib/falClient";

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
 * Upload a client-painted mask (a PNG data URL) to fal storage through the guarded proxy and
 * return a URL the fill model can fetch for `mask_url`. fal can't read a data: URL directly, and
 * the storage upload path is already on the proxy allowlist, so the FAL_KEY still never leaves
 * the server.
 */
export async function uploadMaskToFal(maskDataUrl: string): Promise<string> {
  const blob = dataUrlToBlob(maskDataUrl);
  const file = new File([blob], "mask.png", { type: "image/png" });
  return fal.storage.upload(file);
}
