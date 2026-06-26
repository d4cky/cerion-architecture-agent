"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Turnstile, { TURNSTILE_ENABLED } from "@/components/auth/Turnstile";
import { authCallbackUrl } from "@/lib/auth/appOrigin";

type Mode = "password" | "magic";
type Step = "credentials" | "mfa";

export function LoginForm({ signupsOpen = true }: { signupsOpen?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackError = searchParams.get("error");

  const [mode, setMode] = useState<Mode>("password");
  const [isSignup, setIsSignup] = useState(false);
  const [step, setStep] = useState<Step>("credentials");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);

  const [sent, setSent] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Bot-check token (Cloudflare Turnstile). Undefined/unused when Turnstile isn't configured.
  const [captchaToken, setCaptchaToken] = useState<string>("");

  const supabase = createClient();

  function goHome() {
    router.push("/dashboard");
    router.refresh();
  }

  // After a password sign-in, route to the TOTP step if the account has MFA enrolled.
  async function continueAfterPassword() {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.nextLevel !== aal.currentLevel) {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const totp = factors?.totp?.[0];
      if (!totp) {
        setError("This account requires MFA but has no verified authenticator.");
        return;
      }
      const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({ factorId: totp.id });
      if (challengeErr || !challenge) {
        setError(challengeErr?.message ?? "Could not start MFA challenge.");
        return;
      }
      setFactorId(totp.id);
      setChallengeId(challenge.id);
      setStep("mfa");
      return;
    }
    goHome();
  }

  async function submitCredentials() {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === "magic") {
        const redirectTo = authCallbackUrl();
        const { error: otpErr } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          // When signups are paused, only let EXISTING users get a link — no new accounts.
          options: {
            emailRedirectTo: redirectTo,
            captchaToken: captchaToken || undefined,
            shouldCreateUser: signupsOpen ? undefined : false,
          },
        });
        if (otpErr) setError(otpErr.message);
        else setSent(true);
        return;
      }

      if (isSignup) {
        if (!signupsOpen) {
          setError("New signups are paused right now. Please check back soon.");
          return;
        }
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: authCallbackUrl(), captchaToken: captchaToken || undefined },
        });
        if (signUpErr) {
          setError(signUpErr.message);
          return;
        }
        // Supabase hides duplicate signups — empty identities means the email is already registered.
        if (data.user && data.user.identities?.length === 0) {
          setError("An account with this email already exists. Sign in instead.");
          setIsSignup(false);
          return;
        }
        // When email confirmation is off, signUp returns a session immediately — sign the user in
        // instead of telling them to wait for a mail that will never arrive.
        if (data.session) {
          await continueAfterPassword();
          return;
        }
        setInfo("Account created. Check your email for a confirmation link, then sign in.");
        setIsSignup(false);
        return;
      }

      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        options: { captchaToken: captchaToken || undefined },
      });
      if (signInErr) {
        setError(signInErr.message);
        return;
      }
      await continueAfterPassword();
    } finally {
      setBusy(false);
    }
  }

  async function verifyMfa() {
    if (!factorId || !challengeId) return;
    setError(null);
    setBusy(true);
    try {
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId,
        challengeId,
        code: code.trim(),
      });
      if (verifyErr) setError(verifyErr.message);
      else goHome();
    } finally {
      setBusy(false);
    }
  }

  const captchaOk = !TURNSTILE_ENABLED || !!captchaToken;
  const canSubmit =
    (mode === "magic"
      ? !!email.trim()
      : !!email.trim() && password.length >= (isSignup ? 8 : 1)) && captchaOk;

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/cerion-logo-light.png" alt="Cerion" className="h-10 w-10 dark:hidden" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/cerion-logo-dark.png" alt="Cerion" className="hidden h-10 w-10 dark:block" />
        <h1 className="font-display text-2xl text-cerion-ink dark:text-neutral-100">Cerion</h1>
      </div>

      {callbackError && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Sign-in link failed: {decodeURIComponent(callbackError)}
        </p>
      )}
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      {info && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{info}</p>}
      {!signupsOpen && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          New signups are paused. Existing members can still sign in.
        </p>
      )}

      {step === "mfa" ? (
        <>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            Enter the 6-digit code from your authenticator app.
          </p>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => { if (e.key === "Enter" && code.length === 6) void verifyMfa(); }}
            placeholder="123456"
            className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2 text-center text-lg tracking-[0.3em]"
          />
          <button
            type="button"
            onClick={verifyMfa}
            disabled={busy || code.length !== 6}
            className="min-h-[44px] rounded-lg bg-cerion-accent px-3 py-2 font-medium text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40"
          >
            {busy ? "Verifying…" : "Verify"}
          </button>
        </>
      ) : sent ? (
        <div className="space-y-2 text-sm text-neutral-600 dark:text-neutral-300">
          <p>Check your email for the sign-in link.</p>
          <button type="button" onClick={() => setSent(false)} className="text-xs font-medium text-cerion-accent hover:underline">
            ← Back
          </button>
        </div>
      ) : (
        <>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && mode === "magic" && canSubmit) void submitCredentials(); }}
            placeholder="you@studio.com"
            autoComplete="email"
            className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2"
          />

          {mode === "password" && (
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && canSubmit) void submitCredentials(); }}
              placeholder={isSignup ? "Create a password (min 8 chars)" : "Password"}
              autoComplete={isSignup ? "new-password" : "current-password"}
              className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2"
            />
          )}

          {TURNSTILE_ENABLED && <Turnstile onVerify={setCaptchaToken} />}

          <button
            type="button"
            onClick={submitCredentials}
            disabled={busy || !canSubmit}
            className="min-h-[44px] rounded-lg bg-cerion-accent px-3 py-2 font-medium text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40"
          >
            {busy
              ? "Working…"
              : mode === "magic"
                ? "Send magic link"
                : isSignup
                  ? "Create account"
                  : "Sign in"}
          </button>

          <div className="flex items-center justify-between text-xs text-neutral-500">
            {mode === "password" && signupsOpen ? (
              <button type="button" onClick={() => { setIsSignup((v) => !v); setError(null); }} className="font-medium text-cerion-accent hover:underline">
                {isSignup ? "Have an account? Sign in" : "Create an account"}
              </button>
            ) : <span />}
            <button
              type="button"
              onClick={() => { setMode((m) => (m === "password" ? "magic" : "password")); setError(null); setInfo(null); }}
              className="font-medium hover:text-neutral-800 dark:hover:text-neutral-200"
            >
              {mode === "password" ? "Email me a magic link" : "Use a password"}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
