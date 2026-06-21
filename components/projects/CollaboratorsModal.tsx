"use client";

import { useCallback, useEffect, useState } from "react";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-5 shadow-2xl dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-cerion-ink dark:text-neutral-100">Collaborators</h2>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200">✕</button>
        </div>
        <p className="mt-1 text-sm text-neutral-500">Invite people by email to view or edit this project together.</p>

        {isOwner && (
          <div className="mt-4 flex gap-2">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void invite(); }}
              placeholder="teammate@studio.com"
              className="min-h-[40px] flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm dark:border-neutral-700"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as "editor" | "viewer")}
              className="min-h-[40px] rounded-lg border border-neutral-300 px-2 text-sm dark:border-neutral-700"
            >
              <option value="editor">Editor</option>
              <option value="viewer">Viewer</option>
            </select>
            <button
              type="button"
              onClick={invite}
              disabled={busy || !email.trim()}
              className="min-h-[40px] rounded-lg bg-cerion-accent px-3 text-sm font-medium text-white transition-colors hover:bg-cerion-accent-dark disabled:opacity-40"
            >
              Invite
            </button>
          </div>
        )}
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

        <div className="mt-4">
          {loading ? (
            <p className="text-sm text-neutral-400">Loading…</p>
          ) : members.length === 0 ? (
            <p className="text-sm text-neutral-400">No collaborators yet.</p>
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {members.map((m) => (
                <li key={m.email} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate text-neutral-700 dark:text-neutral-200">{m.email}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-cerion-accent/10 px-2 py-0.5 text-[10px] font-medium uppercase text-cerion-accent">{m.role}</span>
                    {m.status === "pending" && (
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium uppercase text-neutral-500 dark:bg-neutral-800">pending</span>
                    )}
                    {isOwner && (
                      <button type="button" onClick={() => remove(m.email)} disabled={busy} className="text-xs font-medium text-red-500 hover:text-red-600 disabled:opacity-40">Remove</button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
