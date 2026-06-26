import { Suspense } from "react";
import { LoginForm } from "./LoginForm";
import { getSiteSettings } from "@/lib/site/settings";

export default async function LoginPage() {
  // Read the signups switch before auth so we can hide account creation when it's paused.
  const { signups_open } = await getSiteSettings();
  return (
    <Suspense fallback={<main className="p-6 text-sm text-neutral-500">Loading…</main>}>
      <LoginForm signupsOpen={signups_open} />
    </Suspense>
  );
}
