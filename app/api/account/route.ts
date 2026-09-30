import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { r2List, r2Delete } from "@/lib/storage/r2";

export const runtime = "nodejs";

// GDPR right to erasure: permanently delete the calling user's account and all their data.
// Order: purge their R2 objects (all keys under `<userId>/`), then delete the auth user — which
// cascades through profiles → projects → render_versions/comments/etc. via ON DELETE CASCADE.
export async function DELETE() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const service = createServiceClient();

  // 1. Storage: every render, thumbnail, original, and avatar lives under the user's id prefix;
  //    engine render candidates live under `outputs/<userId>/`.
  try {
    const keys = [...(await r2List(`${user.id}/`)), ...(await r2List(`outputs/${user.id}/`))];
    if (keys.length) await r2Delete(keys);
  } catch (e) {
    console.error("[account] R2 purge failed:", e instanceof Error ? e.message : e);
    // Continue — orphaned objects are recoverable; not deleting the account would be worse.
  }

  // 2. Auth user → cascades the DB rows (profiles/projects/render_versions/...).
  const { error } = await service.auth.admin.deleteUser(user.id);
  if (error) return NextResponse.json({ error: "delete_failed" }, { status: 500 });

  // Best-effort: clear the caller's session cookies.
  await supabase.auth.signOut().catch(() => {});
  return NextResponse.json({ ok: true });
}
