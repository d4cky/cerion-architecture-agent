"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const searchParams = useSearchParams();
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const supabase = createClient();

  async function signIn() {
    setError(null);
    const redirectTo = `${window.location.origin}/auth/callback`;

    const { error: signInError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo },
    });
    if (signInError) setError(signInError.message);
    else setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <div className="flex items-center gap-3">
        <img src="/brand/cerion-logo-light.png" alt="Cerion" className="h-10 w-10 dark:hidden" />
        <img src="/brand/cerion-logo-dark.png" alt="Cerion" className="hidden h-10 w-10 dark:block" />
        <h1 className="font-display text-2xl text-cerion-ink dark:text-neutral-100">Cerion</h1>
      </div>

      {callbackError && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Sign-in link failed: {decodeURIComponent(callbackError)}
        </p>
      )}

      {sent ? (
        <div className="space-y-2 text-sm text-neutral-600">
          <p>Check your email for the sign-in link.</p>
          <p className="text-xs text-neutral-500">
            Open the link in this browser. In Supabase → Authentication → URL configuration, set Site URL
            to <span className="font-mono text-neutral-700">{typeof window !== "undefined" ? window.location.origin : "http://localhost:3000"}</span>{" "}
            and add <span className="font-mono">…/auth/callback</span> under Redirect URLs.
          </p>
        </div>
      ) : (
        <>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@studio.com"
            className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2"
          />
          <button
            type="button"
            onClick={signIn}
            disabled={!email.trim()}
            className="min-h-[44px] rounded-lg bg-cerion-accent px-3 py-2 font-medium text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40"
          >
            Send magic link
          </button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </>
      )}
    </main>
  );
}
