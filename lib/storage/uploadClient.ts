// CLIENT-SAFE direct-upload helper. Replaces the old Supabase sign → uploadToSignedUrl →
// signed-download dance with a single presigned PUT to R2. Because serving is public + CDN,
// the viewable URL is known immediately (no third round-trip).
import { publicUrl } from "@/lib/storage";

export interface UploadedImage {
  /** Stored object key (e.g. `<userId>/originals/<uuid>-name.png`). */
  path: string;
  /** Public CDN URL the model / UI can read immediately. */
  url: string;
}

/**
 * Upload a user-picked file straight to R2 and return its key + public URL.
 * Throws with a short message on any step failure (callers surface their own copy).
 */
export async function uploadImageToStorage(file: File): Promise<UploadedImage> {
  const signRes = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
  });
  if (!signRes.ok) throw new Error("Could not get an upload URL");
  const { url, path } = (await signRes.json()) as { url: string; path: string };

  // The presigned PUT was signed with this Content-Type, so it must match exactly.
  const putRes = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  });
  if (!putRes.ok) throw new Error(`Upload failed (${putRes.status})`);

  return { path, url: publicUrl(path) };
}
