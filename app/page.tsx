import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Root URL — send signed-in users to the dashboard, everyone else to login.
export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  redirect(user ? "/dashboard" : "/login");
}
