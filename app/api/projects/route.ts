import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { signRenders } from "@/lib/storage";
import { createProjectSchema } from "@/lib/validation";
import { logEvent } from "@/lib/events";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = createProjectSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  const { title, inputKind, sourcePath } = parsed.data;

  // text_to_image projects have no source image — sourcePath is null.
  if (inputKind !== "text_to_image" && !sourcePath) {
    return NextResponse.json({ error: "source_image_required" }, { status: 400 });
  }

  const { data: project, error: pErr } = await supabase
    .from("projects")
    .insert({ user_id: user.id, title, input_kind: inputKind, source_image_url: sourcePath ?? null })
    .select()
    .single();
  if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });

  // v0 is the base version — null image_url for text_to_image (nothing to show yet).
  const { data: v0, error: vErr } = await supabase
    .from("render_versions")
    .insert({ project_id: project.id, image_url: sourcePath ?? null, status: "ready", resolution: "final", created_by: user.id, author_email: user.email ?? null })
    .select()
    .single();
  if (vErr) return NextResponse.json({ error: vErr.message }, { status: 500 });

  await logEvent(supabase, { userId: user.id, projectId: project.id, type: "project_created" });
  return NextResponse.json({ project, v0 });
}

export async function GET(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const trash = req.nextUrl.searchParams.get("trash") === "1";
  let query = supabase
    .from("projects")
    .select("*, render_versions(count)")
    .order(trash ? "deleted_at" : "created_at", { ascending: false });

  query = trash ? query.not("deleted_at", "is", null) : query.is("deleted_at", null);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  const projects = data ?? [];
  const ids = projects.map((p) => p.id);

  // Thumbnail = newest render image per project (base/source image when there are no renders yet).
  const pathByProject = new Map<string, string>();
  if (ids.length > 0) {
    const { data: vrows } = await supabase
      .from("render_versions")
      .select("project_id, image_url, created_at")
      .in("project_id", ids)
      .not("image_url", "is", null)
      .order("created_at", { ascending: false });
    for (const r of vrows ?? []) {
      if (!pathByProject.has(r.project_id)) pathByProject.set(r.project_id, r.image_url as string);
    }
  }

  const service = createServiceClient();
  // Cover tiles only need the thumbnail — sign thumbs (one round-trip) and fall back to the full
  // image only for legacy renders that predate thumbnails.
  const rendered = await signRenders(service, [...pathByProject.values()]);
  const thumbByProject = new Map<string, string>();
  for (const [pid, path] of pathByProject) {
    const r = rendered.get(path);
    if (r) thumbByProject.set(pid, r.thumbUrl ?? r.url);
  }

  return NextResponse.json({
    // `shared` = a project owned by someone else that the user collaborates on (RLS
    // now returns those too, alongside owned projects).
    projects: projects.map((p) => ({ ...p, thumbnailUrl: thumbByProject.get(p.id), shared: p.user_id !== user.id })),
  });
}
