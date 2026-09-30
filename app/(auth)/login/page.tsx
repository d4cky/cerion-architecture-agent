import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";
import { AuthShell } from "@/components/auth/AuthShell";
import { getSiteSettings } from "@/lib/site/settings";
import { safeNextPath } from "@/lib/auth/flow";

export const metadata: Metadata = {
  title: "Log in · Cerion",
  description: "Log in to your Cerion studio.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; email?: string; mfa?: string; reset?: string }>;
}) {
  const sp = await searchParams;
  // Read the signups switch so the "no account yet?" path is honest when sign-ups are paused.
  const { signups_open } = await getSiteSettings();
  return (
    <AuthShell tab="login">
      <LoginForm
        signupsOpen={signups_open}
        next={safeNextPath(sp.next)}
        initialError={sp.error ?? null}
        initialEmail={sp.email ?? ""}
        resumeMfa={sp.mfa === "1"}
        startInReset={sp.reset === "1"}
      />
    </AuthShell>
  );
}
