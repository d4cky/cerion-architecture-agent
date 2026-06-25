import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canUseApp } from "@/lib/access";
import SignOutButton from "@/components/SignOutButton";

// Shown to authenticated-but-unapproved users (invite-only beta). Lives OUTSIDE the (app)
// group so the app layout's gate doesn't redirect-loop into it.
export default async function WaitlistPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("tier, approved")
    .eq("id", user.id)
    .maybeSingle();
  const p = profile as { tier?: string | null; approved?: boolean | null } | null;

  // Already approved (e.g. just granted) → straight into the app.
  if (canUseApp({ email: user.email, tier: p?.tier, approved: p?.approved })) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 dark:bg-neutral-950">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-cerion-accent" aria-hidden />
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">You&apos;re on the waitlist</h1>
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
          Cerion is in a private beta. We&apos;ve recorded <span className="font-medium">{user.email}</span> and
          will email you the moment your access is approved.
        </p>
        <p className="mt-2 text-xs text-neutral-400">Thanks for your patience — we&apos;re letting people in gradually.</p>
        <div className="mt-6">
          <SignOutButton />
        </div>
      </div>
    </main>
  );
}
