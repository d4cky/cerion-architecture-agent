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
  const [filter, setFilter] = useState<"all" | "shared" | "private">("all");

  const tokenByProject = useMemo(
    () => new Map((shares ?? []).map((s) => [s.projectId, s.token])),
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

  async function revoke(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/projects/${id}/share`, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["shares"] });
    } finally {
      setBusyId(null);
    }
  }

  async function copy(id: string, token: string) {
    await navigator.clipboard.writeText(shareUrl(token));
    setCopiedId(id);
    setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1500);
  }

  const sharedCount = tokenByProject.size;
  const visible = (projects ?? []).filter((p) => {
    if (filter === "shared") return tokenByProject.has(p.id);
    if (filter === "private") return !tokenByProject.has(p.id);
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
          const token = tokenByProject.get(p.id);
          const busy = busyId === p.id;
          const renders = p.render_versions[0]?.count ?? 0;
          return (
            <li key={p.id} className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                <Thumb project={p} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate font-medium text-neutral-800">{p.title}</p>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        token ? "bg-green-50 text-green-700" : "bg-neutral-100 text-neutral-400"
                      }`}
                    >
                      {token ? "Shared" : "Private"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    {renders} render{renders !== 1 ? "s" : ""}
                    {token ? " · anyone with the link can view" : ""}
                  </p>
                </div>
                {token ? (
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => copy(p.id, token)} className="min-h-[38px] rounded-lg border border-neutral-300 px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
                      {copiedId === p.id ? "Copied!" : "Copy link"}
                    </button>
                    <button type="button" onClick={() => revoke(p.id)} disabled={busy} className="min-h-[38px] rounded-lg border border-red-200 px-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40">
                      {busy ? "…" : "Revoke"}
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
                  <a
                    href={shareUrl(token)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                  >
                    Open ↗
                  </a>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
