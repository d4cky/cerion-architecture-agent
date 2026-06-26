import { redirect } from "next/navigation";
import { getSiteSettings } from "@/lib/site/settings";

// Shown when the operator flips maintenance mode on. Lives OUTSIDE the (app) group so the app
// layout's gate can redirect here without looping. If maintenance is off, bounce back to the app.
export default async function MaintenancePage() {
  const settings = await getSiteSettings();
  if (!settings.maintenance_mode) redirect("/dashboard");

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 p-6 dark:bg-neutral-950">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-cerion-accent" aria-hidden />
        <h1 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100">We&apos;ll be right back</h1>
        <p className="mt-3 text-sm text-neutral-600 dark:text-neutral-400">
          {settings.maintenance_message?.trim()
            ? settings.maintenance_message
            : "Cerion is briefly down for maintenance. Please check back shortly."}
        </p>
        <p className="mt-2 text-xs text-neutral-400">Your saved projects and versions are safe.</p>
      </div>
    </main>
  );
}
