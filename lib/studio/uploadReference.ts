import { createClient } from "@/lib/supabase/client";

const RENDERS_BUCKET = "renders";

/**
 * Upload a user-picked reference image to storage and return a signed URL the
 * model can read. Reuses the same sign → uploadToSignedUrl → signed-download
 * round-trip the source-image and batch flows use, so reference styles land in
 * the same bucket and obey the same RLS.
 */
export async function uploadReferenceImage(file: File): Promise<string> {
  const signRes = await fetch("/api/uploads/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
  });
  if (!signRes.ok) throw new Error("Could not get an upload URL");
  const { path, token } = (await signRes.json()) as { path: string; token: string };

  const supabase = createClient();
  const { error: upErr } = await supabase.storage
    .from(RENDERS_BUCKET)
    .uploadToSignedUrl(path, token, file, { contentType: file.type });
  if (upErr) throw new Error(upErr.message);

  const dlRes = await fetch("/api/uploads/signed-download", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path }),
  });
  if (!dlRes.ok) throw new Error("Could not sign the uploaded image");
  const { signedUrl } = (await dlRes.json()) as { signedUrl: string };
  return signedUrl;
}
