import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createApiTokenSchema } from "@/lib/validation";
import { generateApiToken } from "@/lib/headless/auth";

export const runtime = "nodejs";

/** List the caller's API tokens (metadata only — never the plaintext or hash). */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data } = await supabase
    .from("api_tokens")
    .select("id, name, prefix, last_used_at, revoked_at, created_at")
    .order("created_at", { ascending: false });
  return NextResponse.json({ tokens: data ?? [] });
}

/** Mint a new token. The plaintext is returned exactly once; only its hash is stored. */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = createApiTokenSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_request" }, { status: 400 });

  const { raw, hash, prefix } = generateApiToken();
  const { data, error } = await supabase
    .from("api_tokens")
    .insert({ user_id: user.id, name: parsed.data.name, token_hash: hash, prefix })
    .select("id, name, prefix, created_at")
    .single();
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });

  // `token` is the only time the plaintext is ever exposed.
  return NextResponse.json({ ...data, token: raw }, { status: 201 });
}

/** Revoke a token by id (RLS scopes the update to the owner). */
export async function DELETE(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "missing_id" }, { status: 400 });

  const { error } = await supabase
    .from("api_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
