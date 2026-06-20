import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { renameVersionSchema } from "@/lib/validation";

export async function PATCH(req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  const { versionId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = renameVersionSchema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("render_versions")
    .update({ title: parsed.data.title })
    .eq("id", versionId)
    .select()
    .single();

  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  return NextResponse.json(data);
}
