"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

interface ProjectRow {
  id: string;
  title: string;
}

interface ShareState {
  token?: string;
  loading?: boolean;
  copied?: boolean;
}

async function fetchProjects(): Promise<ProjectRow[]> {
  const res = await fetch("/api/projects");
  if (!res.ok) throw new Error("failed to load projects");
  return ((await res.json()) as { projects: ProjectRow[] }).projects;
}

async function fetchShare(projectId: string): Promise<string | undefined> {
  const res = await fetch(`/api/projects/${projectId}/share`);
  if (!res.ok) return undefined;
  const { share } = (await res.json()) as { share: { token: string } | null };
  return share?.token;
}

export default function TeamPage() {
  const { data: projects, isLoading, error } = useQuery({ queryKey: ["projects", "active"], queryFn: fetchProjects });
  const [shares, setShares] = useState<Record<string, ShareState>>({});

  function shareUrl(token: string) {
    return `${typeof window !== "undefined" ? window.location.origin : ""}/share/${token}`;
  }

  function patch(id: string, s: ShareState) {
    setShares((prev) => ({ ...prev, [id]: { ...prev[id], ...s } }));
  }

  async function ensureLoaded(id: string) {
    if (shares[id]?.token !== undefined || shares[id]?.loading) return;
    patch(id, { loading: true });
    const token = await fetchShare(id);
    patch(id, { token, loading: false });
  }

  async function createLink(id: string) {
    patch(id, { loading: true });
    const res = await fetch(`/api/projects/${id}/share`, { method: "POST" });
    if (res.ok) {
      const { share } = (await res.json()) as { share: { token: string } };
      patch(id, { token: share.token, loading: false });
    } else {
      patch(id, { loading: false });
    }
  }

  async function revoke(id: string) {
    patch(id, { loading: true });
    await fetch(`/api/projects/${id}/share`, { method: "DELETE" });
    patch(id, { token: undefined, loading: false, copied: false });
  }

  async function copy(id: string, token: string) {
    await navigator.clipboard.writeText(shareUrl(token));
    patch(id, { copied: true });
    setTimeout(() => patch(id, { copied: false }), 1500);
  }

  return (
    <main className="mx-auto max-w-[900px] animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600">Team &amp; sharing</span>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Team &amp; sharing</h1>
      <p className="mt-1 text-sm text-neutral-500">Share a read-only link to a project&apos;s renders. Anyone with the link can review them — no account needed.</p>

      {isLoading && <p className="mt-7 text-sm text-neutral-500">Loading projects…</p>}
      {error && <p className="mt-7 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">Could not load projects.</p>}

      {projects && projects.length === 0 && (
        <div className="mt-7 rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center text-sm text-neutral-500">
          Create a project first, then share it here.
        </div>
      )}

      <ul className="mt-7 flex flex-col gap-3">
        {(projects ?? []).map((p) => {
          const s = shares[p.id] ?? {};
          return (
            <li
              key={p.id}
              onMouseEnter={() => void ensureLoaded(p.id)}
              className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="min-w-0 flex-1 truncate font-medium text-neutral-800">{p.title}</p>
                {s.token ? (
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => copy(p.id, s.token!)} className="min-h-[38px] rounded-lg border border-neutral-300 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                      {s.copied ? "Copied!" : "Copy link"}
                    </button>
                    <button type="button" onClick={() => revoke(p.id)} disabled={s.loading} className="min-h-[38px] rounded-lg border border-red-200 px-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40">
                      Revoke
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => createLink(p.id)} disabled={s.loading} className="min-h-[38px] shrink-0 rounded-lg bg-neutral-900 px-4 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40">
                    {s.loading ? "…" : "Create share link"}
                  </button>
                )}
              </div>
              {s.token && (
                <p className="mt-3 truncate rounded-lg bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-500">{shareUrl(s.token)}</p>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
