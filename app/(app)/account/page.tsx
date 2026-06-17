import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ThemeToggle from "@/components/ThemeToggle";
import SignOutButton from "@/components/SignOutButton";

export const dynamic = "force-dynamic";

function fmtDate(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
}

export default async function AccountPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto max-w-[720px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700 dark:hover:text-neutral-200">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600 dark:text-neutral-300">Account settings</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight dark:text-neutral-100">Account settings</h1>

      {/* Profile */}
      <section className="mt-7 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">Profile</h2>
        <dl className="mt-4 divide-y divide-neutral-100 text-sm dark:divide-neutral-800">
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
          <p className="text-sm text-neutral-500">Sign out of Architect Loop on this device.</p>
          <SignOutButton />
        </div>
      </section>
    </main>
  );
}
