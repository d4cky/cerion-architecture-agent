"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Turnstile, { TURNSTILE_ENABLED } from "@/components/auth/Turnstile";
import { authCallbackUrl } from "@/lib/auth/appOrigin";
import { friendlyAuthError, isValidEmail, normalizeEmail } from "@/lib/auth/flow";
import { Divider, FormNotice, PasswordField, SubmitButton, TextField } from "@/components/auth/fields";

type Step = "credentials" | "magic-sent" | "reset" | "reset-sent" | "mfa";

/**
 * Log in: password (default), emailed sign-in link, forgot-password, and the TOTP step for accounts
 * with MFA. The TOTP step resumes after a refresh (?mfa=1 — the middleware sends a half-signed-in
 * session here), so the second factor can't be skipped by navigating away.
 */
export function LoginForm({
  signupsOpen,
  next,
  initialError,
  initialEmail,
  resumeMfa,
  startInReset,
}: {
  signupsOpen: boolean;
  next: string;
  initialError: string | null;
  initialEmail: string;
  resumeMfa: boolean;
  startInReset: boolean;
}) {
  const router = useRouter();
  // The browser client (a singleton) is only ever created in handlers and effects, never during
  // render: this page is prerendered at build time, where there is no Supabase config to read.

  const [step, setStep] = useState<Step>(startInReset ? "reset" : "credentials");
  const [email, setEmail] = useState(initialEmail);
  const [emailTouched, setEmailTouched] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(initialError ? decodeURIComponent(initialError) : null);
  const [busy, setBusy] = useState<null | "password" | "magic" | "reset" | "mfa">(null);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  const emailOk = isValidEmail(email);
  const emailError = emailTouched && email && !emailOk ? "Enter a valid email address." : null;
  const captchaOk = !TURNSTILE_ENABLED || !!captchaToken;

  const goNext = useCallback(() => {
    router.replace(next);
    router.refresh();
  }, [router, next]);

  /** After a password sign-in (or on ?mfa=1): route to TOTP if the account has a verified factor. */
  const continueAfterPassword = useCallback(async (): Promise<boolean> => {
    const { data: aal } = await createClient().auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
      const { data: factors } = await createClient().auth.mfa.listFactors();
      const totp = factors?.totp?.[0];
      if (!totp) {
        setError("This account requires two-factor authentication but has no verified authenticator. Contact support.");
        return true;
      }
      const { data: challenge, error: challengeErr } = await createClient().auth.mfa.challenge({ factorId: totp.id });
      if (challengeErr || !challenge) {
        setError(friendlyAuthError(challengeErr?.message, "mfa"));
        return true;
      }
      setFactorId(totp.id);
      setChallengeId(challenge.id);
      setStep("mfa");
      return true;
    }
    return false;
  }, []);

  // Resume the TOTP step for a session that signed in with a password but hasn't finished MFA.
  useEffect(() => {
    if (!resumeMfa) return;
    void (async () => {
      const { data } = await createClient().auth.getSession();
      if (!data.session) {
        setError("Your sign-in expired. Log in again.");
        return;
      }
      await continueAfterPassword();
    })();
  }, [resumeMfa, continueAfterPassword]);

  useEffect(() => {
    if (step === "mfa") codeRef.current?.focus();
  }, [step]);

  async function signInWithPassword(e: React.FormEvent) {
    e.preventDefault();
    setEmailTouched(true);
    if (!emailOk || !password || !captchaOk) return;
    setError(null);
    setBusy("password");
    try {
      const { error: err } = await createClient().auth.signInWithPassword({
        email: normalizeEmail(email),
        password,
        options: { captchaToken: captchaToken || undefined },
      });
      if (err) {
        setError(friendlyAuthError(err.message, "signin"));
        return;
      }
      if (!(await continueAfterPassword())) goNext();
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : null, "signin"));
    } finally {
      setBusy(null);
      setCaptchaReset((n) => n + 1);
    }
  }

  async function sendMagicLink() {
    setEmailTouched(true);
    if (!emailOk || !captchaOk) return;
    setError(null);
    setBusy("magic");
    try {
      const { error: err } = await createClient().auth.signInWithOtp({
        email: normalizeEmail(email),
        options: {
          emailRedirectTo: authCallbackUrl(next),
          captchaToken: captchaToken || undefined,
          // When sign-ups are paused, only existing members get a link — no new accounts.
          shouldCreateUser: signupsOpen ? undefined : false,
        },
      });
      if (err) setError(friendlyAuthError(err.message, "magic"));
      else setStep("magic-sent");
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : null, "magic"));
    } finally {
      setBusy(null);
      setCaptchaReset((n) => n + 1);
    }
  }

  async function sendReset(e: React.FormEvent) {
    e.preventDefault();
    setEmailTouched(true);
    if (!emailOk || !captchaOk) return;
    setError(null);
    setBusy("reset");
    try {
      const { error: err } = await createClient().auth.resetPasswordForEmail(normalizeEmail(email), {
        redirectTo: authCallbackUrl("/update-password"),
        captchaToken: captchaToken || undefined,
      });
      // Same screen whether or not the address has an account — no account enumeration.
      if (err && !/not found/i.test(err.message)) setError(friendlyAuthError(err.message, "reset"));
      else setStep("reset-sent");
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : null, "reset"));
    } finally {
      setBusy(null);
      setCaptchaReset((n) => n + 1);
    }
  }

  async function verifyMfa(e?: React.FormEvent) {
    e?.preventDefault();
    if (!factorId || !challengeId || code.length !== 6) return;
    setError(null);
    setBusy("mfa");
    try {
      const { error: err } = await createClient().auth.mfa.verify({ factorId, challengeId, code });
      if (err) {
        setError(friendlyAuthError(err.message, "mfa"));
        setCode("");
        // A challenge is single-use; issue a fresh one so the next code can be checked.
        const { data: challenge } = await createClient().auth.mfa.challenge({ factorId });
        if (challenge) setChallengeId(challenge.id);
        return;
      }
      goNext();
    } finally {
      setBusy(null);
    }
  }

  async function useDifferentAccount() {
    await createClient().auth.signOut();
    setStep("credentials");
    setCode("");
    setPassword("");
    setError(null);
    router.replace("/login");
    router.refresh();
  }

  // ── Steps ─────────────────────────────────────────────────────────────────────────────────────

  if (step === "mfa") {
    return (
      <div className="animate-tile-in">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Two-factor</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Enter your code</h1>
        <p className="mt-2 text-sm text-white/60">Open your authenticator app and enter the 6-digit code for Cerion.</p>
        <form onSubmit={verifyMfa} className="mt-7 space-y-4">
          {error && <FormNotice tone="error">{error}</FormNotice>}
          <TextField
            ref={codeRef}
            label="Authentication code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(ev) => {
              const v = ev.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(v);
            }}
            placeholder="123456"
            className="[&_input]:text-center [&_input]:font-display [&_input]:text-2xl [&_input]:tracking-[0.4em]"
          />
          <SubmitButton type="submit" busy={busy === "mfa"} busyLabel="Verifying…" disabled={code.length !== 6}>
            Verify and continue
          </SubmitButton>
        </form>
        <button type="button" onClick={useDifferentAccount} className="mt-5 text-sm text-white/55 hover:text-cerion-paper">
          ← Use a different account
        </button>
      </div>
    );
  }

  if (step === "magic-sent" || step === "reset-sent") {
    return (
      <div className="animate-tile-in">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Check your email</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">
          {step === "magic-sent" ? "Your sign-in link is on its way" : "Reset link sent"}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-white/65">
          {step === "magic-sent" ? (
            <>We sent a link to <span className="font-medium text-cerion-paper">{normalizeEmail(email)}</span>. Open it on this device and browser to log in.</>
          ) : (
            <>If <span className="font-medium text-cerion-paper">{normalizeEmail(email)}</span> has a Cerion account, a link to choose a new password is on its way.</>
          )}
        </p>
        <p className="mt-2 text-xs text-white/40">Nothing after a few minutes? Check spam, or try again.</p>
        <button
          type="button"
          onClick={() => {
            setStep("credentials");
            setError(null);
          }}
          className="mt-8 text-sm font-medium text-cerion-accent hover:underline"
        >
          ← Back to log in
        </button>
      </div>
    );
  }

  if (step === "reset") {
    return (
      <div className="animate-tile-in">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Password</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Reset your password</h1>
        <p className="mt-2 text-sm text-white/60">We&apos;ll email you a link to choose a new one.</p>
        <form onSubmit={sendReset} className="mt-7 space-y-4" noValidate>
          {error && <FormNotice tone="error">{error}</FormNotice>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
            onBlur={() => setEmailTouched(true)}
            error={emailError}
            placeholder="you@studio.com"
            autoFocus
          />
          {TURNSTILE_ENABLED && <Turnstile onVerify={setCaptchaToken} theme="dark" resetSignal={captchaReset} />}
          <SubmitButton type="submit" busy={busy === "reset"} busyLabel="Sending…" disabled={!email || !captchaOk}>
            Send reset link
          </SubmitButton>
        </form>
        <button
          type="button"
          onClick={() => {
            setStep("credentials");
            setError(null);
          }}
          className="mt-5 text-sm text-white/55 hover:text-cerion-paper"
        >
          ← Back to log in
        </button>
      </div>
    );
  }

  return (
    <div className="animate-tile-in">
      <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">Welcome back</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Log in to your studio</h1>
      <p className="mt-2 text-sm text-white/60">Your projects and every version are where you left them.</p>

      <form onSubmit={signInWithPassword} className="mt-7 space-y-4" noValidate>
        {error && <FormNotice tone="error">{error}</FormNotice>}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(ev) => setEmail(ev.target.value)}
          onBlur={() => setEmailTouched(true)}
          error={emailError}
          placeholder="you@studio.com"
          autoFocus={!initialEmail}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(ev) => setPassword(ev.target.value)}
          autoFocus={!!initialEmail}
          aside={
            <button
              type="button"
              onClick={() => {
                setStep("reset");
                setError(null);
              }}
              className="text-xs text-white/50 hover:text-cerion-paper"
            >
              Forgot password?
            </button>
          }
        />
        {TURNSTILE_ENABLED && <Turnstile onVerify={setCaptchaToken} theme="dark" resetSignal={captchaReset} />}
        <SubmitButton type="submit" busy={busy === "password"} busyLabel="Logging in…" disabled={!email || !password || !captchaOk || busy !== null}>
          Log in
        </SubmitButton>
      </form>

      <div className="my-6">
        <Divider>or</Divider>
      </div>

      <SubmitButton type="button" variant="ghost" onClick={sendMagicLink} busy={busy === "magic"} busyLabel="Sending link…" disabled={busy !== null || !captchaOk}>
        Email me a sign-in link
      </SubmitButton>
      <p className="mt-2 text-center text-xs text-white/40">No password needed — we&apos;ll send a one-time link.</p>

      <p className="mt-8 text-sm text-white/55">
        {signupsOpen ? (
          <>
            New to Cerion?{" "}
            <Link href={`/signup${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-cerion-accent hover:underline">
              Create an account
            </Link>
          </>
        ) : (
          <>New sign-ups are paused right now — existing members can still log in.</>
        )}
      </p>
    </div>
  );
}
