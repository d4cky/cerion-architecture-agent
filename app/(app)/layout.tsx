import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { publicUrl } from "@/lib/storage";
import { canUseApp, isOperator } from "@/lib/access";
import { getSiteSettings } from "@/lib/site/settings";
import AccountMenu from "@/components/AccountMenu";
import { SiteBanner } from "@/components/SiteBanner";
import { UsageMeter } from "@/components/usage/UsageMeter";
import { asTier } from "@/lib/usage/limits";
import { defaultPlanLabel } from "@/lib/usage/status";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  // The sign-up trigger (0029) creates the profile with the account. This insert-if-missing is
  // only a fallback for projects where that migration isn't applied yet — it never overwrites.
  await supabase.from("profiles").upsert({ id: user.id, email: user.email }, { onConflict: "id", ignoreDuplicates: true });

  // Claim any collaboration invites addressed to this (verified) email — links pending
  // membership rows to the now-known user_id. Service client: bypasses RLS, scoped to
  // this authenticated user's own email so it can only ever claim its own invites.
  if (user.email) {
    await createServiceClient()
      .from("project_members")
      .update({ user_id: user.id })
      .is("user_id", null)
      .eq("invited_email", user.email);
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("avatar_url, tier, approved")
    .eq("id", user.id)
    .maybeSingle();
  const p = profile as { tier?: string | null; approved?: boolean | null } | null;

  // Invite-only gate: unapproved users see the waitlist page (operator email always allowed).
  if (!canUseApp({ email: user.email, tier: p?.tier, approved: p?.approved })) {
    redirect("/waitlist");
  }

  // Maintenance gate: when the operator flips maintenance mode on, lock everyone out EXCEPT the
  // operator/admins (so they can still verify the app while it's "offline" for users).
  const site = await getSiteSettings();
  const isStaff = isOperator(user.email) || p?.tier === "admin";
  if (site.maintenance_mode && !isStaff) {
    redirect("/maintenance");
  }

  // The plan shown to the user is derived from tier (the field that actually sets their limits);
  // profiles.plan is deprecated. The usage meter shows the operator-editable label from tier_limits.
  const planLabel = defaultPlanLabel(asTier(p?.tier));

  // Public CDN URL for the nav avatar; null → initials fallback in the menu.
  const avatarPath = (profile as { avatar_url?: string | null } | null)?.avatar_url ?? null;
  const avatarUrl = avatarPath ? publicUrl(avatarPath) : null;

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950">
      <div className="h-1 w-full bg-cerion-accent" aria-hidden />
      <SiteBanner initial={site} isStaff={isStaff} />
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/80 backdrop-blur-md dark:border-neutral-800 dark:bg-neutral-900/80">
        <div className="mx-auto flex h-14 w-full items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="flex items-center gap-2 tracking-tight text-cerion-ink dark:text-neutral-100">
            <img src="/brand/cerion-logo-light.png" alt="Cerion" className="h-7 w-7 dark:hidden" />
            <img src="/brand/cerion-logo-dark.png" alt="Cerion" className="hidden h-7 w-7 dark:block" />
            <span className="font-display text-lg leading-none">Cerion</span>
          </Link>
          <div className="flex items-center gap-2">
            <UsageMeter />
            <AccountMenu email={user.email ?? "Account"} planLabel={planLabel} avatarUrl={avatarUrl} />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
