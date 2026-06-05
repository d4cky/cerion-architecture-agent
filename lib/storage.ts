import type { SupabaseClient } from "@supabase/supabase-js";

export const RENDERS_BUCKET = process.env.RENDERS_BUCKET ?? "renders";

export function renderPath(userId: string, projectId: string, versionId: string) {
  return `${userId}/${projectId}/${versionId}.png`;
}

// Server-side: download an ephemeral fal image and store it permanently. One image,
// a few seconds — comfortably inside the Hobby function limit.
export async function persistFromUrl(sb: SupabaseClient, path: string, url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`persistFromUrl: fetch failed ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const { error } = await sb.storage
    .from(RENDERS_BUCKET)
    .upload(path, buf, { contentType: "image/png", upsert: true });
  if (error) throw error;
  return path;
}

export async function signDownload(sb: SupabaseClient, path: string, ttlSeconds = 7 * 24 * 3600) {
  const { data, error } = await sb.storage.from(RENDERS_BUCKET).createSignedUrl(path, ttlSeconds);
  if (error) throw error;
  return data.signedUrl;
}
