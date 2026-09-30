// Pure helpers for the sign-up / log-in flow: safe post-auth redirects, input validation and
// user-facing error copy. No I/O, so the rules are unit-tested (lib/auth/__tests__/flow.test.ts).

export const DEFAULT_AFTER_AUTH = "/dashboard";

/** Auth entry pages a signed-in user should be bounced off, and never sent back to. */
export const AUTH_ENTRY_PATHS = ["/login", "/signup"] as const;

/**
 * A `?next=` value is only honoured if it's a same-origin path. `startsWith("/")` alone is not
 * enough: `//evil.com` and `/\evil.com` are protocol-relative URLs that browsers resolve to
 * another host. Also refuses auth pages (loops) and API routes (a JSON blob is no place to land).
 */
export function safeNextPath(raw: string | null | undefined, fallback: string = DEFAULT_AFTER_AUTH): string {
  if (!raw || typeof raw !== "string") return fallback;
  const candidate = raw.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.startsWith("/\\")) return fallback;
  // Control characters (incl. encoded newlines) have no business in a path we redirect to.
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return fallback;
  let url: URL;
  try {
    url = new URL(candidate, "https://cerion.invalid");
  } catch {
    return fallback;
  }
  if (url.origin !== "https://cerion.invalid") return fallback;
  const path = url.pathname;
  if ((AUTH_ENTRY_PATHS as readonly string[]).includes(path) || path.startsWith("/auth/") || path.startsWith("/api/")) {
    return fallback;
  }
  return `${path}${url.search}${url.hash}`;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const e = normalizeEmail(email);
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

export const PASSWORD_MIN = 8;
/** bcrypt (Supabase Auth) ignores everything past 72 bytes — refuse rather than silently truncate. */
export const PASSWORD_MAX = 72;

export type PasswordStrength = "too_short" | "weak" | "fair" | "strong";

export function passwordStrength(pw: string): PasswordStrength {
  if (pw.length < PASSWORD_MIN) return "too_short";
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length;
  const uniq = new Set(pw).size;
  if (uniq <= 3) return "weak";
  if (pw.length >= 14 && classes >= 2) return "strong";
  if (pw.length >= 10 && classes >= 3) return "strong";
  if (classes >= 2) return "fair";
  return "weak";
}

/** First problem with a new password, or null when it's acceptable. */
export function passwordProblem(pw: string, email?: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (new TextEncoder().encode(pw).length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (passwordStrength(pw) === "weak") return "Too easy to guess — mix letters with numbers or symbols.";
  const local = email ? normalizeEmail(email).split("@")[0] : "";
  if (local.length >= 4 && pw.toLowerCase().includes(local)) return "Don't include your email name in the password.";
  return null;
}

export type AuthContext = "signin" | "signup" | "magic" | "reset" | "update" | "mfa" | "resend";

/**
 * Supabase Auth error → copy a person can act on. Unknown messages pass through (they're already
 * human-readable) rather than being replaced by a vague "something went wrong".
 */
export function friendlyAuthError(message: string | null | undefined, context: AuthContext): string {
  const m = (message ?? "").toLowerCase();
  if (!m) return "Something went wrong. Please try again.";
  if (m.includes("invalid login credentials")) return "That email and password don't match. Try again, or reset your password.";
  if (m.includes("email not confirmed")) return "Confirm your email first — we sent you a link when you signed up.";
  if (m.includes("user already registered") || m.includes("already been registered")) return "An account with this email already exists. Log in instead.";
  if (m.includes("signups not allowed") || m.includes("signup is disabled")) return "New sign-ups are paused right now. Existing members can still log in.";
  if (m.includes("rate limit") || m.includes("too many requests") || m.includes("over_email_send_rate_limit")) {
    return context === "signin"
      ? "Too many attempts. Wait a minute, then try again."
      : "We've sent a lot of emails to this address recently. Wait a minute, then try again.";
  }
  if (m.includes("for security purposes, you can only request this after")) {
    const secs = m.match(/after (\d+) seconds?/)?.[1];
    return `Please wait${secs ? ` ${secs} seconds` : " a moment"} before requesting another email.`;
  }
  if (m.includes("captcha")) return "The bot check didn't go through. Complete it again, then retry.";
  if (m.includes("password should be") || m.includes("weak password") || m.includes("password is known")) {
    return "Choose a stronger password — longer, with a mix of letters, numbers or symbols.";
  }
  if (m.includes("same password") || m.includes("different from the old")) return "Your new password must be different from the current one.";
  if (m.includes("invalid totp") || m.includes("invalid code") || (context === "mfa" && m.includes("invalid"))) {
    return "That code didn't work. Codes change every 30 seconds — enter the current one.";
  }
  if (m.includes("expired")) return "That link or code has expired. Request a new one.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Can't reach Cerion right now. Check your connection and try again.";
  return message ?? "Something went wrong. Please try again.";
}
