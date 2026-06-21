"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Eye, Pencil, X } from "lucide-react";
import { userColor } from "@/lib/presence/userColor";

interface Member {
  email: string;
  role: string;
  status: "active" | "pending";
}

const ERRORS: Record<string, string> = {
  only_owner_can_invite: "Only the owner can invite collaborators.",
  cannot_invite_self: "That's you — you already own this project.",
  already_invited: "That person is already a collaborator.",
  rate_limited: "Too many invites — try again shortly.",
  invalid_request: "Enter a valid email address.",
};

const ROLE_COPY: Record<"editor" | "viewer", { label: string; blurb: string }> = {
  editor: { label: "Can edit", blurb: "Generate, edit and approve renders" },
  viewer: { label: "Can view", blurb: "Browse renders and history only" },
};

function initials(email: string): string {
  const name = email.split("@")[0] ?? email;
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

function RoleBadge({ role }: { role: string }) {
  const isEditor = role === "editor" || role === "owner";
  const Icon = isEditor ? Pencil : Eye;
  const label = role === "owner" ? "Owner" : isEditor ? "Can edit" : "Can view";
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
      <Icon className="h-3 w-3" /> {label}
    </span>
  );
}

export default function CollaboratorsModal({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}/members`);
    if (res.ok) {
      const data = (await res.json()) as { isOwner: boolean; members: Member[] };
      setMembers(data.members);
      setIsOwner(data.isOwner);
    }
    setLoading(false);
  }, [projectId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch-on-mount
  useEffect(() => { void load(); }, [load]);

  async function invite() {
    if (!email.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), role }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(ERRORS[body.error ?? ""] ?? "Couldn't send the invite.");
        return;
      }
      setEmail("");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function remove(target: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/members`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: target }),
      });
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-neutral-100 px-6 py-5 dark:border-neutral-800">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-cerion-ink dark:text-neutral-100">Share this project</h2>
            <p className="mt-0.5 text-sm text-neutral-500">Work together in real time — invite teammates as editors or viewers.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800 dark:hover:text-neutral-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Invite */}
        {isOwner && (
          <div className="border-b border-neutral-100 px-6 py-5 dark:border-neutral-800">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void invite(); }}
                placeholder="teammate@studio.com"
                className="min-h-[44px] flex-1 rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-cerion-accent focus:ring-2 focus:ring-cerion-accent/20 dark:border-neutral-700 dark:bg-neutral-800"
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "editor" | "viewer")}
                className="min-h-[44px] rounded-xl border border-neutral-300 px-3 text-sm outline-none focus:border-cerion-accent dark:border-neutral-700 dark:bg-neutral-800"
              >
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button
                type="button"
                onClick={invite}
                disabled={busy || !email.trim()}
                className="min-h-[44px] rounded-xl bg-cerion-accent px-5 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark active:scale-[0.98] disabled:opacity-40"
              >
                Invite
              </button>
            </div>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-neutral-400">
              {role === "editor" ? <Pencil className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              {ROLE_COPY[role].blurb}.
            </p>
            {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          </div>
        )}

        {/* People with access */}
        <div className="px-6 py-5">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-neutral-400">
            People with access
          </p>
          {loading ? (
            <p className="py-4 text-sm text-neutral-400">Loading…</p>
          ) : members.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-200 px-4 py-6 text-center dark:border-neutral-700">
              <p className="text-sm text-neutral-500">No collaborators yet.</p>
              <p className="mt-0.5 text-xs text-neutral-400">Invite someone above to start working together.</p>
            </div>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-y-auto">
              {members.map((m) => (
                <li
                  key={m.email}
                  className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800/60"
                >
                  <span
                    style={{ backgroundColor: userColor(m.email) }}
                    className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                  >
                    {initials(m.email)}
                    {m.status === "active" && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-emerald-500 dark:border-neutral-900">
                        <Check className="h-2 w-2 text-white" strokeWidth={3.5} />
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-neutral-800 dark:text-neutral-100">{m.email}</p>
                    <p className="text-xs text-neutral-400">{m.status === "pending" ? "Invite pending" : "Active"}</p>
                  </div>
                  <RoleBadge role={m.role} />
                  {isOwner && (
                    <button
                      type="button"
                      onClick={() => remove(m.email)}
                      disabled={busy}
                      className="rounded-lg px-2 py-1 text-xs font-medium text-neutral-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-40 dark:hover:bg-red-950/40"
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
