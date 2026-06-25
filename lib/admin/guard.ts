import { createClient } from "@/lib/supabase/server";
import { isOperator } from "@/lib/access";

export type AdminGate =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403 };

/** Admin-only gate for /api/admin/* routes. Reads the caller's profile via RLS (own row);
 *  the operator email is always treated as admin. */
export async function requireAdmin(): Promise<AdminGate> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401 };
  if (isOperator(user.email)) return { ok: true, userId: user.id };
  const { data } = await supabase.from("profiles").select("tier").eq("id", user.id).maybeSingle();
  if ((data as { tier?: string } | null)?.tier !== "admin") return { ok: false, status: 403 };
  return { ok: true, userId: user.id };
}
