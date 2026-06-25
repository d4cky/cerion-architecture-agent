import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { requireAdmin } from "@/lib/admin/guard";

export const runtime = "nodejs";

export interface WaitlistUser {
  id: string;
  email: string | null;
  tier: string;
  approved: boolean;
  created_at: string | null;
}

/** List the most recent unapproved users awaiting access. Admin-gated. */
export async function GET() {
  const gate = await requireAdmin();
  if (!gate.ok) return NextResponse.json({ error: gate.status === 401 ? "unauthorized" : "forbidden" }, { status: gate.status });

  const service = createServiceClient();
  const { data } = await service
    .from("profiles")
    .select("id, email, tier, approved, created_at")
    .eq("approved", false)
    .order("created_at", { ascending: false })
    .limit(200);

  return NextResponse.json({ pending: (data ?? []) as WaitlistUser[] });
}

/** Approve (or revoke) a user by id. Body: { userId, approved }. Admin-gated. */
export async function POST(req: NextRequest) {
  const gate = await requireAdmin();
  if (!gate.ok) return NextResponse.json({ error: gate.status === 401 ? "unauthorized" : "forbidden" }, { status: gate.status });

  const body = (await req.json().catch(() => ({}))) as { userId?: string; approved?: boolean };
  if (!body.userId || typeof body.approved !== "boolean") {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const service = createServiceClient();
  const { error } = await service.from("profiles").update({ approved: body.approved }).eq("id", body.userId);
  if (error) return NextResponse.json({ error: "server_error" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
