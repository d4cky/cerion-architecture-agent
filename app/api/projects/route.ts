import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { inputKindSchema } from "@/lib/validation";
import { logEvent } from "@/lib/events";

const createSchema = z.object({
  title: z.string().min(1),
  inputKind: inputKindSchema,
  sourcePath: z.string().min(1), // storage path returned by /uploads/sign
});

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = createSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
  const { title, inputKind, sourcePath } = parsed.data;

  // RLS enforces user_id ownership on insert.
  const { data: project, error: pErr } = await supabase
    .from("projects")
    .insert({ user_id: user.id, title, input_kind: inputKind, source_image_url: sourcePath })
    .select()
    .single();
  if (pErr) return NextResponse.json({ error: pErr.message }, { status: 500 });

  // v0 = the uploaded original, already "ready".
  const { data: v0, error: vErr } = await supabase
    .from("render_versions")
    .insert({ project_id: project.id, image_url: sourcePath, status: "ready", resolution: "final" })
    .select()
    .single();
  if (vErr) return NextResponse.json({ error: vErr.message }, { status: 500 });

  await logEvent(supabase, { userId: user.id, projectId: project.id, type: "project_created" });
  return NextResponse.json({ project, v0 });
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ projects: data });
}
