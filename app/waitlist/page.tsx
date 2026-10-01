import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canUseApp } from "@/lib/access";
import SignOutButton from "@/components/SignOutButton";
import { AuthShell } from "@/components/auth/AuthShell";
import { StageTheme, STAGE_THEME_SCRIPT } from "@/components/brand/StageTheme";
import { WaitlistWatcher } from "./WaitlistWatcher";
import { LaunchPlanQuestion } from "./LaunchPlanQuestion";
import { PAYER_IDS, PLAN_INTEREST_IDS, foundingOfferLine, type Payer, type PlanInterest } from "@/lib/landing/launch";

export const metadata: Metadata = { title: "You're on the list · Cerion" };
export const dynamic = "force-dynamic";

// Shown to signed-in, not-yet-approved users (invite-only beta). Lives OUTSIDE the (app) group so
// the app layout's gate doesn't redirect-loop into it. Approval happens in Cerion Hub; the watcher
// re-checks while the tab is open, so the user is let in without having to refresh.
export default async function WaitlistPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=%2Fdashboard");

  const { data: profile } = await supabase
    .from("profiles")
    .select("tier, approved, created_at")
    .eq("id", user.id)
    .maybeSingle();
  const p = profile as { tier?: string | null; approved?: boolean | null; created_at?: string | null } | null;

  // Already approved (e.g. just granted) → straight into the app.
  if (canUseApp({ email: user.email, tier: p?.tier, approved: p?.approved })) redirect("/dashboard");

  const since = p?.created_at ?? user.created_at;

  // Place in line and the launch-plan answer (0037). Read separately so a database without that
  // migration still shows the page — it just leaves out the position and starts the question blank.
  const [{ data: pos }, { data: answer }] = await Promise.all([
    supabase.rpc("waitlist_position"),
    supabase.from("profiles").select("plan_interest, payer").eq("id", user.id).maybeSingle(),
  ]);
  const position = typeof pos === "number" && pos > 0 ? pos : null;
  const a = answer as { plan_interest?: string | null; payer?: string | null } | null;
  const initialPlan = (PLAN_INTEREST_IDS as readonly string[]).includes(a?.plan_interest ?? "") ? (a!.plan_interest as PlanInterest) : null;
  const initialPayer = (PAYER_IDS as readonly string[]).includes(a?.payer ?? "") ? (a!.payer as Payer) : null;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: STAGE_THEME_SCRIPT }} />
      <StageTheme />
      <AuthShell>
        <div className="animate-tile-in">
          <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Private beta</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight">You&apos;re on the list</h1>
          <p className="mt-3 text-sm leading-relaxed text-white/65">
            Your account for <span className="font-medium text-cerion-paper">{user.email}</span> is ready. We&apos;re
            letting studios in gradually — we&apos;ll email you the moment yours is approved, and this page will open
            the studio on its own if you keep it open.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-cerion-accent">{foundingOfferLine()}</p>
          <dl className="mt-7 divide-y divide-white/[0.07] rounded-md border border-white/10 text-sm">
            <div className="flex justify-between px-4 py-3">
              <dt className="text-white/50">Account</dt>
              <dd className="text-cerion-paper">Created</dd>
            </div>
            {position !== null && (
              <div className="flex justify-between px-4 py-3">
                <dt className="text-white/50">Place in line</dt>
                <dd className="font-medium tabular-nums text-cerion-paper">#{position}</dd>
              </div>
            )}
            <div className="flex justify-between px-4 py-3">
              <dt className="text-white/50">Joined the list</dt>
              <dd className="text-cerion-paper">
                {since ? new Date(since).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—"}
              </dd>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <dt className="text-white/50">Access</dt>
              <dd>
                <WaitlistWatcher />
              </dd>
            </div>
          </dl>
          <LaunchPlanQuestion initialPlan={initialPlan} initialPayer={initialPayer} />
          <div className="mt-8">
            <SignOutButton className="text-sm text-white/55 transition-colors hover:text-cerion-paper" />
          </div>
        </div>
      </AuthShell>
    </>
  );
}
