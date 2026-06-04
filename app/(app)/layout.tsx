import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Ensure a profile row exists (RLS lets a user upsert only their own).
  await supabase.from("profiles").upsert({ id: user.id, email: user.email });

  return <div className="min-h-screen bg-neutral-50">{children}</div>;
}
