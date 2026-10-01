import type { Metadata } from "next";
import { SignupForm } from "./SignupForm";
import { AuthShell } from "@/components/auth/AuthShell";
import { getSiteSettings } from "@/lib/site/settings";
import { safeNextPath } from "@/lib/auth/flow";

export const metadata: Metadata = {
  title: "Sign up · Cerion",
  description: "Create your Cerion account — render, revise and keep every version.",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; email?: string }>;
}) {
  const sp = await searchParams;
  const { signups_open, auto_approve_signups } = await getSiteSettings();
  return (
    <AuthShell tab="signup">
      <SignupForm
        signupsOpen={signups_open}
        waitlist={signups_open && !auto_approve_signups}
        next={safeNextPath(sp.next)}
        initialEmail={sp.email ?? ""}
      />
    </AuthShell>
  );
}
