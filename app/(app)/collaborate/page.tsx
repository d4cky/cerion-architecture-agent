"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import type { Collaboration, CollaborationMember } from "@/app/api/collaborations/route";

const CollaboratorsModal = dynamic(() => import("@/components/projects/CollaboratorsModal"), { ssr: false });

async function fetchCollaborations(): Promise<Collaboration[]> {
  const res = await fetch("/api/collaborations");
  if (!res.ok) throw new Error("failed to load collaborations");
  return ((await res.json()) as { collaborations: Collaboration[] }).collaborations;
}

function initials(email: string): string {
  const name = email.split("@")[0] ?? email;
  const parts = name.split(/[._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}
function tint(email: string): string {
  const palette = ["bg-cerion-ink", "bg-cerion-accent-dark", "bg-emerald-700", "bg-violet-700", "bg-rose-700", "bg-sky-700"];
  let h = 0;
  for (let i = 0; i < email.length; i++) h = (h * 31 + email.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

function Avatars({ members }: { members: CollaborationMember[] }) {
  const visible = members.slice(0, 6);
  const overflow = members.length - visible.length;
  return (
    <div className="flex -space-x-2">
      {visible.map((m) => (
        <span
          key={m.email}
          title={`${m.email} · ${m.role}${m.status === "pending" ? " (pending)" : ""}`}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-2 ring-white dark:ring-neutral-900 ${tint(m.email)} ${m.status === "pending" ? "opacity-50" : ""}`}
        >
          {initials(m.email)}
        </span>
      ))}
      {overflow > 0 && (
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-neutral-200 text-[10px] font-semibold text-neutral-600 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
          +{overflow}
        </span>
      )}
    </div>
  );
}

export default function CollaboratePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["collaborations"], queryFn: fetchCollaborations });
  const [manageId, setManageId] = useState<string | null>(null);

  return (
    <main className="mx-auto w-full max-w-4xl animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-2 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700 dark:hover:text-neutral-200">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600 dark:text-neutral-300">Collaboration</span>
      </div>
      <h1 className="flex items-center gap-2.5 text-2xl tracking-tight">
        <span className="h-6 w-1.5 rounded-sm bg-cerion-accent" aria-hidden />
        <span className="font-display">Collaboration</span>
      </h1>
      <p className="mt-1 text-sm text-neutral-500">Projects you share with your team — invite people and jump back in together.</p>

      {isLoading ? (
        <p className="mt-8 text-sm text-neutral-400">Loading…</p>
      ) : error ? (
        <p className="mt-8 text-sm text-red-600">Couldn&apos;t load collaborations.</p>
      ) : !data || data.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center dark:border-neutral-700 dark:bg-neutral-900">
          <Users className="mx-auto h-8 w-8 text-neutral-300" />
          <p className="mt-3 text-sm font-medium text-neutral-700 dark:text-neutral-200">No shared projects yet</p>
          <p className="mt-1 text-sm text-neutral-500">Open any project and hit “Share” to invite teammates as editors or viewers.</p>
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {data.map((c) => (
            <li
              key={c.id}
              className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800 dark:bg-neutral-900"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium text-neutral-900 dark:text-neutral-100">
                  <span className="truncate">{c.title}</span>
                  {c.shared && (
                    <span className="shrink-0 rounded-full bg-cerion-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-cerion-accent">Shared with you</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-neutral-400">
                  {c.members.length} collaborator{c.members.length === 1 ? "" : "s"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {c.members.length > 0 && <Avatars members={c.members} />}
                {!c.shared && (
                  <button
                    type="button"
                    onClick={() => setManageId(c.id)}
                    className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:border-cerion-accent/50 dark:border-neutral-700 dark:text-neutral-200"
                  >
                    Manage
                  </button>
                )}
                <Link
                  href={`/projects/${c.id}`}
                  className="rounded-lg bg-cerion-accent px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-cerion-accent-dark"
                >
                  Open
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      {manageId && <CollaboratorsModal projectId={manageId} onClose={() => setManageId(null)} />}
    </main>
  );
}
