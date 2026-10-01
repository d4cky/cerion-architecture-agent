import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui/PageHeader";
import { createClient } from "@/lib/supabase/server";
import ThemeToggle from "@/components/ThemeToggle";
import SignOutButton from "@/components/SignOutButton";
import DataControls from "@/components/account/DataControls";
import ChangePassword from "@/components/account/ChangePassword";
import ImproveCerionSetting from "@/components/account/ImproveCerionSetting";
import MfaSettings from "@/components/account/MfaSettings";
import UsageHeatmap from "@/components/account/UsageHeatmap";
import { aggregateUsage, type UsageRow } from "@/lib/usage/aggregate";
import { availableYears, buildYearGrid } from "@/lib/usage/contribution";
import type { UserTier } from "@/lib/usage/limits";
import { getUsageStatus } from "@/lib/usage/ledger";
import { formatCredits, formatRefill, type UsageStatus } from "@/lib/usage/status";
import { versionCredits } from "@/lib/engine/models/registry";
import { createServiceClient } from "@/lib/supabase/service";
import AvatarUpload from "@/components/account/AvatarUpload";
import { publicUrl } from "@/lib/storage";
import { shortModelName } from "@/lib/ui/modelLabel";

export const dynamic = "force-dynamic";

function fmtDate(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

function UsageStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 dark:border-neutral-800 dark:bg-neutral-950/40">
      <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-400">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums text-neutral-900 dark:text-neutral-100">{value}</p>
    </div>
  );
}

/** What the plan grants, in words: "500 credits to start — they don't expire." */
function planAllowance(s: UsageStatus): string {
  const c = s.credits;
  if (c.limit === null) return "Unlimited credits.";
  const tools = s.included.limit ? ` Plus ${s.included.limit} included precision-tool ${s.included.limit === 1 ? "run" : "runs"} a day.` : "";
  if (c.period === "once") return `${formatCredits(c.limit)} to start — they don't expire.${tools}`;
  const refill = formatRefill(c);
  return `${formatCredits(c.limit)} a ${c.period === "day" ? "day" : "month"}${refill ? `, next refill ${refill}` : ""}.${tools}`;
}

const PLAN_BLURB: Record<UserTier, string> = {
  trial: "Every workflow at draft resolution, to see what Cerion does with your projects.",
  paid: "The full studio for real project work.",
  admin: "Internal account.",
};

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("avatar_url")
    .eq("id", user.id)
    .maybeSingle();

  // Public CDN URL for avatar display. Null → initials fallback.
  const avatarPath = (profile as { avatar_url?: string | null } | null)?.avatar_url ?? null;
  const avatarUrl = avatarPath ? publicUrl(avatarPath) : null;

  // Account usage metering (RLS scopes render_versions to this user's projects).
  const { data: usageRows } = await supabase
    .from("render_versions")
    .select("model_used, created_at, resolution");
  const rows = (usageRows ?? []) as UsageRow[];
  const usage = aggregateUsage(rows);
  // One contribution board per calendar year the account has existed (newest first), so days
  // before sign-up are never shown as if the account could have rendered then.
  const signup = user.created_at ? new Date(user.created_at) : undefined;
  const grids = availableYears(signup).map((year) => buildYearGrid(rows, year, { signup }));

  // Today's plan, limits and spend — the same server computation as the header meter.
  const status = await getUsageStatus(createServiceClient(), user.id);

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <PageHeader
        title="Account settings"
        description="Manage your profile, subscription, credits and security."
      />

      {/* Profile */}
      <section className="mt-7 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Profile</h2>
        <div className="mt-4">
          <AvatarUpload email={user.email ?? "you"} initialUrl={avatarUrl} />
        </div>
        <dl className="mt-4 divide-y divide-neutral-100 border-t border-neutral-100 pt-2 text-sm dark:divide-neutral-800 dark:border-neutral-800">
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-neutral-500">Email</dt>
            <dd className="font-medium text-neutral-800 dark:text-neutral-100">{user.email}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-neutral-500">Member since</dt>
            <dd className="font-medium text-neutral-800 dark:text-neutral-100">{fmtDate(user.created_at)}</dd>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <dt className="text-neutral-500">Sign-in method</dt>
            <dd className="font-medium capitalize text-neutral-800 dark:text-neutral-100">{user.app_metadata?.provider ?? "email"}</dd>
          </div>
        </dl>
      </section>

      {/* Subscription — derived from tier, the field that actually sets the limits */}
      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Subscription</h2>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2">
              <span className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{status.planLabel} plan</span>
              <span className="rounded-full bg-neutral-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white dark:bg-neutral-100 dark:text-neutral-900">Current</span>
            </p>
            <p className="mt-1 text-sm text-neutral-500">
              {PLAN_BLURB[status.tier]} {planAllowance(status)}
            </p>
          </div>
          <button type="button" disabled title="Billing coming soon" className="shrink-0 cursor-not-allowed rounded-lg border border-neutral-200 px-4 py-2 text-sm font-medium text-neutral-400 dark:border-neutral-700">
            Manage plan
          </button>
        </div>
      </section>

      {/* Usage */}
      <section id="usage" className="mt-5 scroll-mt-20 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Usage</h2>
          <span className="text-[11px] text-neutral-400">
            {status.credits.limit === null
              ? `${formatCredits(status.credits.used)} used`
              : `${formatCredits(status.credits.remaining ?? 0)} left of ${formatCredits(status.credits.limit)}`}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <UsageStat label="Renders (total)" value={usage.totalRenders.toLocaleString()} />
          <UsageStat label="Credits (total)" value={usage.totalCredits.toLocaleString("en-US")} />
          <UsageStat label="Renders (30d)" value={usage.last30Renders.toLocaleString()} />
          <UsageStat label="Credits (30d)" value={usage.last30Credits.toLocaleString("en-US")} />
        </div>
        <p className="mt-2 text-[11px] text-neutral-400">
          Plan-included tools count as 0 here.{status.included.limit !== 0 && status.included.remaining !== null
            ? ` Included tool runs left today: ${status.included.remaining} of ${status.included.limit}.`
            : ""}
        </p>

        {/* GitHub-style usage contribution board */}
        <div className="mt-5">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-neutral-400">Usage activity</p>
          <UsageHeatmap grids={grids} />
        </div>

        {/* Per-model breakdown */}
        {usage.models.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-neutral-400">By model</p>
            <ul className="divide-y divide-neutral-100 text-sm dark:divide-neutral-800">
              {usage.models.map((m) => (
                <li key={m.model} className="flex items-center justify-between py-2">
                  <span className="font-medium text-neutral-700 dark:text-neutral-200">{shortModelName(m.model)}</span>
                  <span className="text-neutral-500">
                    {m.renders.toLocaleString()} render{m.renders === 1 ? "" : "s"} ·{" "}
                    {versionCredits(m.model) === 0 ? "included" : formatCredits(m.credits)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-neutral-400">
              {usage.finalRenders.toLocaleString()} final (4K) · {usage.draftRenders.toLocaleString()} draft
            </p>
          </div>
        )}
      </section>

      {/* Security */}
      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Security</h2>

        <div className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Password</h3>
          <p className="mt-1 text-sm text-neutral-500">Set or change the password used to sign in.</p>
          <ChangePassword />
        </div>

        <div className="mt-6 border-t border-neutral-100 pt-5 dark:border-neutral-800">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Two-factor authentication</h3>
          <p className="mt-1 text-sm text-neutral-500">
            Require a time-based code from an authenticator app when signing in.
          </p>
          <MfaSettings />
        </div>
      </section>

      {/* Appearance */}
      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Appearance</h2>
        <div className="mt-3 flex items-center justify-between">
          <p className="text-sm text-neutral-500">Theme for this device</p>
          <ThemeToggle />
        </div>
      </section>

      {/* Session */}
      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Session</h2>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-sm text-neutral-500">Sign out of Cerion on this device.</p>
          <SignOutButton />
        </div>
      </section>

      {/* Improve Cerion (migration 0033) */}
      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Improve Cerion</h2>
        <ImproveCerionSetting />
      </section>

      {/* Your data (GDPR) */}
      <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Your data</h2>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-neutral-500">Download everything we store about you, or permanently delete your account.</p>
          <DataControls />
        </div>
      </section>
    </main>
  );
}
