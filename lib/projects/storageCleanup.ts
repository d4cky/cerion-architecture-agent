import type { SupabaseClient } from "@supabase/supabase-js";
import { RENDERS_BUCKET } from "@/lib/storage";
import type { Project, RenderVersion } from "@/lib/db/types";

/** Collect unique storage object paths tied to a project (source + version renders). */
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

/** Best-effort removal of stored images before hard-deleting the project row. */
export async function removeStorageObjects(service: SupabaseClient, paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await service.storage.from(RENDERS_BUCKET).remove(paths);
  if (error) throw error;
}
