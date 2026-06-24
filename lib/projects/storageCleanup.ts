import { thumbKeyFor } from "@/lib/storage";
import { r2Delete } from "@/lib/storage/r2";
import type { Project, RenderVersion } from "@/lib/db/types";

/** Collect unique storage object keys tied to a project (source + version renders). */
export function collectProjectStoragePaths(
  project: Pick<Project, "source_image_url">,
  versions: Pick<RenderVersion, "image_url">[],
): string[] {
  const paths = new Set<string>();
  if (project.source_image_url) paths.add(project.source_image_url);
  for (const v of versions) {
    if (v.image_url) paths.add(v.image_url);
  }
  return [...paths];
}

/** Best-effort removal of stored images (and their thumbnails) from R2 before hard-deleting. */
export async function removeStorageObjects(keys: string[]) {
  if (keys.length === 0) return;
  // Each render has a companion .thumb.jpg; remove both so nothing is orphaned.
  const withThumbs = keys.flatMap((k) => [k, thumbKeyFor(k)]);
  await r2Delete(withThumbs);
}
