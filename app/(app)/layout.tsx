import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import AccountMenu from "@/components/AccountMenu";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // Ensure a profile row exists (RLS lets a user upsert only their own).
  await supabase.from("profiles").upsert({ id: user.id, email: user.email });
  const { data: profile } = await supabase.from("profiles").select("plan").eq("id", user.id).maybeSingle();
  const plan = (profile as { plan?: string } | null)?.plan ?? "studio";

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950">
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/80 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-900 text-sm text-white dark:bg-neutral-100 dark:text-neutral-900">A</span>
            Architect Loop
          </Link>
          <AccountMenu email={user.email ?? "Account"} plan={plan} />
        </div>
      </header>
      {children}
    </div>
  );
}
