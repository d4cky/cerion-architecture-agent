"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ShareSummary } from "@/app/api/shares/route";

interface ProjectRow {
  id: string;
  title: string;
  render_versions: [{ count: number }] | [];
  thumbnailUrl?: string;
}

function Thumb({ project }: { project: ProjectRow }) {
  if (project.thumbnailUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={project.thumbnailUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />;
  }
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-base font-semibold text-neutral-400">
      {project.title.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

async function fetchProjects(): Promise<ProjectRow[]> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error("failed to load projects");
  return ((await res.json()) as { projects: ProjectRow[] }).projects;
}

async function fetchShares(): Promise<ShareSummary[]> {
  const res = await fetch("/api/shares");
  if (!res.ok) throw new Error("failed to load shares");
  return ((await res.json()) as { shares: ShareSummary[] }).shares;
}

export default function TeamPage() {
  const queryClient = useQueryClient();
  const { data: projects, isLoading, error } = useQuery({ queryKey: ["projects", "active"], queryFn: fetchProjects });
  const { data: shares } = useQuery({ queryKey: ["shares"], queryFn: fetchShares });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "shared" | "private">("all");

  const shareByProject = useMemo(
    () => new Map((shares ?? []).map((s) => [s.projectId, s])),
    [shares],
  );

  function shareUrl(token: string) {
    return `${typeof window !== "undefined" ? window.location.origin : ""}/share/${token}`;
  }

  async function createLink(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/projects/${id}/share`, { method: "POST" });
      await queryClient.invalidateQueries({ queryKey: ["shares"] });
    } finally {
      setBusyId(null);
    }
  }

  async function updateLink(id: string, patch: { label?: string | null; expiresInDays?: number | null; allowDownload?: boolean }) {
    setBusyId(id);
    try {
      await fetch(`/api/projects/${id}/share`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      await queryClient.invalidateQueries({ queryKey: ["shares"] });
    } finally {
      setBusyId(null);
    }
  }

  async function revoke(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/projects/${id}/share`, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["shares"] });
      setEditId((e) => (e === id ? null : e));
    } finally {
      setBusyId(null);
    }
  }

  async function copy(id: string, token: string) {
    await navigator.clipboard.writeText(shareUrl(token));
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
  }

  const sharedCount = shareByProject.size;
  const visible = (projects ?? []).filter((p) => {
    if (filter === "shared") return shareByProject.has(p.id);
    if (filter === "private") return !shareByProject.has(p.id);
    return true;
  });

  return (
    <main className="mx-auto max-w-[900px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Team &amp; sharing</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Team &amp; sharing</h1>
      <p className="mt-1 text-sm text-neutral-500">
        Share a read-only link to a project&apos;s renders. Anyone with the link can review them — no account needed.
      </p>

      {projects && projects.length > 0 && (
        <div className="mt-6 flex items-center justify-between gap-3">
          <p className="text-sm text-neutral-500">
            <span className="font-semibold text-neutral-800">{sharedCount}</span> of {projects.length} project{projects.length !== 1 ? "s" : ""} shared
          </p>
          <div className="flex rounded-lg border border-neutral-200 bg-neutral-100 p-0.5 text-sm">
            {(["all", "shared", "private"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`min-h-[34px] rounded-md px-3 font-medium capitalize transition-colors ${
                  filter === f ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-700"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
      )}

      {isLoading && <p className="mt-7 text-sm text-neutral-500">Loading projects…</p>}
      {error && <p className="mt-7 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Could not load projects.</p>}

      {projects && projects.length === 0 && (
        <div className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center text-sm text-neutral-500">
          Create a project first, then share it here.
        </div>
      )}

      <ul className="mt-4 flex flex-col gap-3">
        {visible.map((p) => {
          const share = shareByProject.get(p.id);
          const token = share?.token;
          const busy = busyId === p.id;
          const renders = p.render_versions[0]?.count ?? 0;
          const expired = share?.expiresAt ? new Date(share.expiresAt) < new Date() : false;
          return (
            <li key={p.id} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <Thumb project={p} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium text-neutral-800">{share?.label || p.title}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        expired ? "bg-amber-50 text-amber-700" : token ? "bg-green-50 text-green-700" : "bg-neutral-100 text-neutral-400"
                      }`}
                    >
                      {expired ? "Expired" : token ? "Shared" : "Private"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {renders} render{renders !== 1 ? "s" : ""}
                    {token && share?.expiresAt ? ` · expires ${new Date(share.expiresAt).toLocaleDateString()}` : token ? " · no expiry" : ""}
                  </p>
                </div>
                {token ? (
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => copy(p.id, token)} className="min-h-[38px] rounded-lg border border-neutral-300 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                      {copiedId === p.id ? "Copied!" : "Copy link"}
                    </button>
                    <button type="button" onClick={() => setEditId((e) => (e === p.id ? null : p.id))} className="min-h-[38px] rounded-lg border border-neutral-300 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                      Settings
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => createLink(p.id)} disabled={busy} className="min-h-[38px] shrink-0 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40">
                    {busy ? "…" : "Create share link"}
                  </button>
                )}
              </div>
              {token && (
                <div className="mt-3 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-lg bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-500">{shareUrl(token)}</code>
                  <a href={shareUrl(token)} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50">Open ↗</a>
                </div>
              )}
              {token && share && editId === p.id && (
                <ShareSettings
                  share={share}
                  busy={busy}
                  onSave={(patch) => updateLink(p.id, patch)}
                  onRevoke={() => revoke(p.id)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}

const EXPIRY_CHOICES: { label: string; days: number | null }[] = [
  { label: "No expiry", days: null },
  { label: "7 days", days: 7 },
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
];

function ShareSettings({
  share,
  busy,
  onSave,
  onRevoke,
}: {
  share: ShareSummary;
  busy: boolean;
  onSave: (patch: { label?: string | null; expiresInDays?: number | null; allowDownload?: boolean }) => void;
  onRevoke: () => void;
}) {
  const [label, setLabel] = useState(share.label ?? "");
  const [allowDownload, setAllowDownload] = useState(share.allowDownload);
  // Map the stored expiry back to the nearest preset for display; default to current.
  const [expiryDays, setExpiryDays] = useState<number | null>(() => {
    if (!share.expiresAt) return null;
    const days = Math.round((new Date(share.expiresAt).getTime() - Date.now()) / 86_400_000);
    const match = EXPIRY_CHOICES.find((c) => c.days === days);
    return match ? match.days : 30;
  });

  return (
    <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50/60 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm">
          <span className="mb-1 block text-xs font-medium text-neutral-500">Link label (shown to viewers)</span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Client review — Phase 1"
            className="min-h-[38px] w-full rounded-lg border border-neutral-300 px-3 text-sm outline-none focus:border-neutral-400"
          />
        </label>
        <div className="text-sm">
          <span className="mb-1 block text-xs font-medium text-neutral-500">Expires</span>
          <div className="flex flex-wrap gap-1.5">
            {EXPIRY_CHOICES.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => setExpiryDays(c.days)}
                className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium transition-colors ${expiryDays === c.days ? "bg-neutral-900 text-white" : "bg-white text-neutral-600 ring-1 ring-neutral-200 hover:bg-neutral-100"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className="mt-3 flex items-center gap-2 text-sm text-neutral-600">
        <input type="checkbox" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} />
        Allow viewers to download full-resolution images
      </label>

      <div className="mt-4 flex items-center justify-between">
        <button type="button" onClick={onRevoke} disabled={busy} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-40">
          Revoke link
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onSave({ label: label.trim() || null, expiresInDays: expiryDays, allowDownload })}
          className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save settings"}
        </button>
      </div>
    </div>
  );
}
