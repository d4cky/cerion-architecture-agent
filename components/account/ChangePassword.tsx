"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Set or change the account password. Works whether the user originally signed up
 * with a password or only ever used magic links — Supabase `updateUser` sets the
 * password on the current (authenticated) session either way.
 */
export default function ChangePassword() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const supabase = createClient();

  async function save() {
    setMsg(null);
    if (password.length < 8) return setMsg({ kind: "err", text: "Use at least 8 characters." });
    if (password !== confirm) return setMsg({ kind: "err", text: "Passwords don't match." });
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) setMsg({ kind: "err", text: error.message });
      else {
        setMsg({ kind: "ok", text: "Password updated." });
        setPassword("");
        setConfirm("");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="New password (min 8 chars)"
        autoComplete="new-password"
        className="w-full min-h-[40px] rounded-lg border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700"
      />
      <input
        type="password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
        placeholder="Confirm new password"
        autoComplete="new-password"
        className="w-full min-h-[40px] rounded-lg border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || !password || !confirm}
          className="rounded-lg bg-cerion-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40"
        >
          {busy ? "Saving…" : "Update password"}
        </button>
        {msg && (
          <span className={`text-xs ${msg.kind === "ok" ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</span>
        )}
      </div>
    </div>
  );
}
