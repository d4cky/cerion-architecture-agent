"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import Turnstile, { TURNSTILE_ENABLED } from "@/components/auth/Turnstile";
import { authCallbackUrl } from "@/lib/auth/appOrigin";
import {
  friendlyAuthError,
  isValidEmail,
  normalizeEmail,
  passwordProblem,
  passwordStrength,
  type PasswordStrength,
} from "@/lib/auth/flow";
import { FormNotice, PasswordField, SubmitButton, TextField } from "@/components/auth/fields";
import { foundingOfferLine } from "@/lib/landing/launch";

type Step = "form" | "check-email";

const RESEND_COOLDOWN_S = 60;

const STRENGTH: Record<PasswordStrength, { label: string; lit: number; cls: string }> = {
  too_short: { label: "Too short", lit: 1, cls: "bg-red-400" },
  weak: { label: "Weak", lit: 1, cls: "bg-red-400" },
  fair: { label: "Fair", lit: 2, cls: "bg-amber-400" },
  strong: { label: "Strong", lit: 4, cls: "bg-emerald-400" },
};

/**
 * Create an account. The profile row is created by the database with the account (0029), so there
 * is nothing to "sync" from here — a new user exists in Cerion and in Cerion Hub the moment Supabase
 * Auth accepts them. Whether they go straight in or to the waitlist is the operator's
 * auto-approve switch, and the app layout routes them accordingly.
 */
export function SignupForm({
  signupsOpen,
  waitlist,
  next,
  initialEmail,
}: {
  signupsOpen: boolean;
  /** Auto-approve is off: the account is created now and waits for approval. */
  waitlist: boolean;
  next: string;
  initialEmail: string;
}) {
  const router = useRouter();
  // The browser client (a singleton) is only ever created in handlers, never during render: this
  // page is prerendered at build time, where there is no Supabase config to read.

  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState<{ email?: boolean; password?: boolean }>({});
  const [error, setError] = useState<React.ReactNode | null>(null);
  const [busy, setBusy] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [resendNote, setResendNote] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const emailOk = isValidEmail(email);
  const pwProblem = passwordProblem(password, email);
  const strength = passwordStrength(password);
  const captchaOk = !TURNSTILE_ENABLED || !!captchaToken;
  const canSubmit = signupsOpen && emailOk && !pwProblem && captchaOk && !busy;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched({ email: true, password: true });
    if (!canSubmit) return;
    setError(null);
    setBusy(true);
    try {
      const { data, error: err } = await createClient().auth.signUp({
        email: normalizeEmail(email),
        password,
        options: { emailRedirectTo: authCallbackUrl(next), captchaToken: captchaToken || undefined },
      });
      if (err) {
        setError(friendlyAuthError(err.message, "signup"));
        return;
      }
      // Supabase hides duplicate sign-ups (no enumeration): an existing address comes back with no
      // identities. Don't create a second account — send them to log in with the email filled in.
      if (data.user && data.user.identities?.length === 0) {
        setError(
          <>
            An account with this email already exists.{" "}
            <Link href={`/login?email=${encodeURIComponent(normalizeEmail(email))}`} className="font-medium underline">
              Log in instead
            </Link>
            .
          </>,
        );
        return;
      }
      // Email confirmation off → a session comes back immediately: straight into the product.
      if (data.session) {
        router.replace(next);
        router.refresh();
        return;
      }
      setStep("check-email");
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      setError(friendlyAuthError(err instanceof Error ? err.message : null, "signup"));
    } finally {
      setBusy(false);
      setCaptchaReset((n) => n + 1);
    }
  }

  async function resend() {
    if (cooldown > 0) return;
    setResendNote(null);
    setError(null);
    const { error: err } = await createClient().auth.resend({
      type: "signup",
      email: normalizeEmail(email),
      options: { emailRedirectTo: authCallbackUrl(next) },
    });
    if (err) setError(friendlyAuthError(err.message, "resend"));
    else setResendNote("Sent again. It can take a minute to arrive.");
    setCooldown(RESEND_COOLDOWN_S);
  }

  if (step === "check-email") {
    return (
      <div className="animate-tile-in">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">One more step</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Confirm your email</h1>
        <p className="mt-3 text-sm leading-relaxed text-white/65">
          We sent a confirmation link to <span className="font-medium text-cerion-paper">{normalizeEmail(email)}</span>. Open
          it on this device to {waitlist ? "confirm your place on the waitlist" : "finish creating your studio"}.
        </p>
        <div className="mt-7 space-y-3">
          {error && <FormNotice tone="error">{error}</FormNotice>}
          {resendNote && <FormNotice tone="success">{resendNote}</FormNotice>}
          <SubmitButton type="button" variant="ghost" onClick={resend} disabled={cooldown > 0}>
            {cooldown > 0 ? `Resend email in ${cooldown}s` : "Resend confirmation email"}
          </SubmitButton>
        </div>
        <p className="mt-6 text-xs text-white/40">Can&apos;t find it? Check spam or promotions. Links expire after 24 hours.</p>
        <button
          type="button"
          onClick={() => {
            setStep("form");
            setError(null);
            setResendNote(null);
          }}
          className="mt-6 text-sm text-white/55 hover:text-cerion-paper"
        >
          ← Use a different email
        </button>
      </div>
    );
  }

  const s = STRENGTH[strength];

  return (
    <div className="animate-tile-in">
      <p className="font-display text-xs uppercase tracking-[0.18em] text-cerion-accent">{waitlist ? "Private beta" : "Create your studio"}</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">{waitlist ? "Join the waitlist" : "Start rendering in minutes"}</h1>
      {waitlist ? (
        <>
          <p className="mt-2 text-sm leading-relaxed text-white/60">
            Create your account now. We&apos;re letting studios in gradually, and yours opens the moment it&apos;s approved.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-cerion-accent">{foundingOfferLine()}</p>
        </>
      ) : (
        <p className="mt-2 text-sm text-white/60">Bring a sketch, a massing model or a render. Every version is kept.</p>
      )}

      {!signupsOpen ? (
        <div className="mt-7 space-y-4">
          <FormNotice tone="warn">
            New sign-ups are paused while we let people in gradually. Existing members can still log in.
          </FormNotice>
          <Link
            href="/login"
            className="inline-flex h-11 w-full items-center justify-center rounded-md border border-white/15 text-[15px] font-semibold text-cerion-paper hover:bg-white/[0.05]"
          >
            Log in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
          {error && <FormNotice tone="error">{error}</FormNotice>}
          <TextField
            label="Work email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))}
            error={touched.email && email && !emailOk ? "Enter a valid email address." : null}
            placeholder="you@studio.com"
            autoFocus
          />
          <PasswordField
            label="Password"
            autoComplete="new-password"
            value={password}
            onChange={(ev) => setPassword(ev.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, password: true }))}
            error={touched.password && password && pwProblem ? pwProblem : null}
            hint={
              password ? (
                <span className="flex items-center gap-2">
                  <span className="flex gap-[3px]" aria-hidden>
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i} className={`h-1.5 w-5 rounded-[1px] transition-colors ${i < s.lit ? s.cls : "bg-white/10"}`} />
                    ))}
                  </span>
                  <span>{s.label}</span>
                </span>
              ) : (
                "At least 8 characters — a short phrase works well."
              )
            }
          />
          {TURNSTILE_ENABLED && <Turnstile onVerify={setCaptchaToken} theme="dark" resetSignal={captchaReset} />}
          <SubmitButton type="submit" busy={busy} busyLabel={waitlist ? "Joining…" : "Creating account…"} disabled={!canSubmit}>
            {waitlist ? "Join the waitlist" : "Create account"}
          </SubmitButton>
          <p className="text-xs leading-relaxed text-white/40">
            By creating an account you agree to the{" "}
            <Link href="/terms" className="underline hover:text-white/70">Terms</Link> and{" "}
            <Link href="/privacy" className="underline hover:text-white/70">Privacy Policy</Link>. We use your renders to improve
            Cerion&apos;s models unless you switch that off in Account.
          </p>
        </form>
      )}

      <p className="mt-8 text-sm text-white/55">
        Already have an account?{" "}
        <Link href={`/login${next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-cerion-accent hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
