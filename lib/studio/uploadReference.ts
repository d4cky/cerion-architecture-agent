import { uploadImageToStorage } from "@/lib/storage/uploadClient";

/**
 * Upload a user-picked reference image to R2 and return a public URL the model can read.
 * Uploads land under the user's folder in the same bucket as every other original.
 */
export async function uploadReferenceImage(file: File): Promise<string> {
  const { url } = await uploadImageToStorage(file);
  return url;
}
