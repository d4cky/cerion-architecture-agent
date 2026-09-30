"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { friendlyAuthError, passwordProblem } from "@/lib/auth/flow";
import { FormNotice, PasswordField, SubmitButton } from "@/components/auth/fields";

export function UpdatePasswordForm() {
  const router = useRouter();
  const [session, setSession] = useState<"checking" | "ok" | "missing">("checking");
  const [email, setEmail] = useState<string | undefined>();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The browser client is created in the effect and the handler, never during render: the page is
  // prerendered at build time, where there is no Supabase config (and no session) to read.
  useEffect(() => {
    void createClient()
      .auth.getUser()
      .then(({ data }) => {
        setSession(data.user ? "ok" : "missing");
        setEmail(data.user?.email);
      });
  }, []);

  const problem = passwordProblem(password, email);
  const mismatch = confirm.length > 0 && confirm !== password;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (problem || mismatch || !confirm) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await createClient().auth.updateUser({ password });
      if (err) {
        setError(friendlyAuthError(err.message, "update"));
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (session === "checking") {
    return <p className="text-sm text-white/50">Checking your link…</p>;
  }

  if (session === "missing") {
    return (
      <div className="animate-tile-in">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Link expired</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">This reset link no longer works</h1>
        <p className="mt-3 text-sm text-white/60">Reset links are single-use and expire. Request a fresh one.</p>
        <Link
          href="/login?reset=1"
          className="mt-7 inline-flex h-11 w-full items-center justify-center rounded-md bg-cerion-accent text-[15px] font-semibold text-white hover:bg-cerion-accent-dark"
        >
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <div className="animate-tile-in">
      <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Password</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Choose a new password</h1>
      {email && <p className="mt-2 text-sm text-white/60">For {email}</p>}
      <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
        {error && <FormNotice tone="error">{error}</FormNotice>}
        <PasswordField
          label="New password"
          autoComplete="new-password"
          value={password}
          onChange={(ev) => setPassword(ev.target.value)}
          error={touched && problem ? problem : null}
          hint="At least 8 characters."
          autoFocus
        />
        <PasswordField
          label="Confirm new password"
          autoComplete="new-password"
          value={confirm}
          onChange={(ev) => setConfirm(ev.target.value)}
          error={mismatch ? "The passwords don't match." : null}
        />
        <SubmitButton type="submit" busy={busy} busyLabel="Saving…" disabled={!password || !confirm}>
          Save and continue
        </SubmitButton>
      </form>
    </div>
  );
}
