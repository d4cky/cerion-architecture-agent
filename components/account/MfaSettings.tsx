"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface Factor {
  id: string;
  friendlyName?: string;
  status: string;
}

// Enrollment in progress: the QR + secret returned by mfa.enroll, awaiting a code.
interface Enrolling {
  factorId: string;
  qrCode: string; // SVG data URI
  secret: string;
}

export default function MfaSettings() {
  const supabase = createClient();
  const [factors, setFactors] = useState<Factor[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState<Enrolling | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { data, error: listErr } = await supabase.auth.mfa.listFactors();
    if (listErr) setError(listErr.message);
    // Only verified TOTP factors are active; unverified ones are stale enroll attempts.
    setFactors(
      (data?.totp ?? [])
        .filter((f) => f.status === "verified")
        .map((f) => ({ id: f.id, friendlyName: f.friendly_name ?? undefined, status: f.status })),
    );
    setLoading(false);
  }, [supabase]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-on-mount; state set inside the promise
  useEffect(() => { void refresh(); }, [refresh]);

  async function startEnroll() {
    setError(null);
    setBusy(true);
    try {
      const { data, error: enrollErr } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Authenticator ${new Date().toLocaleDateString()}`,
      });
      if (enrollErr || !data) {
        setError(enrollErr?.message ?? "Could not start enrollment.");
        return;
      }
      setEnrolling({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function verifyEnroll() {
    if (!enrolling) return;
    setError(null);
    setBusy(true);
    try {
      const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({ factorId: enrolling.factorId });
      if (challengeErr || !challenge) {
        setError(challengeErr?.message ?? "Could not create challenge.");
        return;
      }
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: enrolling.factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyErr) {
        setError(verifyErr.message);
        return;
      }
      setEnrolling(null);
      setCode("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function cancelEnroll() {
    if (enrolling) await supabase.auth.mfa.unenroll({ factorId: enrolling.factorId }).catch(() => {});
    setEnrolling(null);
    setCode("");
    setError(null);
  }

  async function remove(factorId: string) {
    setError(null);
    setBusy(true);
    try {
      const { error: unErr } = await supabase.auth.mfa.unenroll({ factorId });
      if (unErr) setError(unErr.message);
      else await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="mt-3 text-sm text-neutral-400">Loading…</p>;

  return (
    <div className="mt-3 space-y-3">
      {error && <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}

      {factors.length > 0 && (
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {factors.map((f) => (
            <li key={f.id} className="flex items-center justify-between py-2 text-sm">
              <span className="flex items-center gap-2 text-neutral-700 dark:text-neutral-200">
                <span className="inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {f.friendlyName ?? "Authenticator app"}
              </span>
              <button
                type="button"
                onClick={() => remove(f.id)}
                disabled={busy}
                className="text-xs font-medium text-red-500 hover:text-red-600 disabled:opacity-40"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      {enrolling ? (
        <div className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-neutral-800 dark:bg-neutral-950/40">
          <p className="text-xs text-neutral-500">
            Scan this QR code with your authenticator app, then enter the 6-digit code to finish.
          </p>
          {/* qr_code is an inline SVG data URI from Supabase */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={enrolling.qrCode} alt="MFA QR code" className="h-40 w-40 rounded-lg bg-white p-2" />
          <p className="break-all font-mono text-[11px] text-neutral-400">Secret: {enrolling.secret}</p>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            onKeyDown={(e) => { if (e.key === "Enter" && code.length === 6) void verifyEnroll(); }}
            placeholder="123456"
            className="w-40 min-h-[40px] rounded-lg border border-neutral-300 px-3 py-2 text-center tracking-[0.3em] dark:border-neutral-700"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={verifyEnroll}
              disabled={busy || code.length !== 6}
              className="rounded-lg bg-cerion-accent px-4 py-2 text-sm font-medium text-white hover:bg-cerion-accent-dark disabled:opacity-40"
            >
              {busy ? "Verifying…" : "Verify & enable"}
            </button>
            <button type="button" onClick={cancelEnroll} className="rounded-lg border border-neutral-200 px-3 py-2 text-sm text-neutral-500 dark:border-neutral-700">
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={startEnroll}
          disabled={busy}
          className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200"
        >
          {factors.length > 0 ? "Add another authenticator" : "Set up authenticator app"}
        </button>
      )}
    </div>
  );
}
