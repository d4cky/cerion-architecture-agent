"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useQuery } from "@tanstack/react-query";
import { Eye, Pencil, Settings2, Users } from "lucide-react";
import type { Collaboration, CollaborationMember } from "@/app/api/collaborations/route";
import { userColor } from "@/lib/presence/userColor";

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

function Avatars({ members }: { members: CollaborationMember[] }) {
  const visible = members.slice(0, 5);
  const overflow = members.length - visible.length;
  if (members.length === 0) {
    return <span className="text-xs text-neutral-400">Just you</span>;
  }
  return (
    <div className="flex -space-x-2.5">
      {visible.map((m) => (
        <span
          key={m.email}
          title={`${m.email} · ${m.role}${m.status === "pending" ? " (pending)" : ""}`}
          style={{ backgroundColor: userColor(m.email) }}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold text-white ring-2 ring-white dark:ring-neutral-900 ${m.status === "pending" ? "opacity-50" : ""}`}
        >
          {initials(m.email)}
        </span>
      ))}
      {overflow > 0 && (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-neutral-200 text-[11px] font-semibold text-neutral-600 ring-2 ring-white dark:bg-neutral-700 dark:text-neutral-200 dark:ring-neutral-900">
          +{overflow}
        </span>
      )}
    </div>
  );
}

function CollabCard({ c, onManage }: { c: Collaboration; onManage: (id: string) => void }) {
  const editors = c.members.filter((m) => m.role === "editor").length;
  const viewers = c.members.filter((m) => m.role === "viewer").length;
  return (
    <li className="group flex flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm transition-shadow hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-neutral-900 dark:text-neutral-100">{c.title}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-neutral-400">
            {editors > 0 && (
              <span className="inline-flex items-center gap-1"><Pencil className="h-3 w-3" />{editors} editor{editors === 1 ? "" : "s"}</span>
            )}
            {viewers > 0 && (
              <span className="inline-flex items-center gap-1"><Eye className="h-3 w-3" />{viewers} viewer{viewers === 1 ? "" : "s"}</span>
            )}
            {editors === 0 && viewers === 0 && <span>No collaborators yet</span>}
          </div>
        </div>
        {c.shared && (
          <span className="shrink-0 rounded-full bg-cerion-accent/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-cerion-accent">Shared with you</span>
        )}
      </div>

      <Avatars members={c.members} />

      <div className="mt-1 flex items-center gap-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
        {!c.shared && (
          <button
            type="button"
            onClick={() => onManage(c.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:border-cerion-accent/50 dark:border-neutral-700 dark:text-neutral-200"
          >
            <Settings2 className="h-4 w-4" /> Manage
          </button>
        )}
        <Link
          href={`/projects/${c.id}`}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-cerion-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark active:scale-[0.98]"
        >
          Open
        </Link>
      </div>
    </li>
  );
}

function Section({ title, hint, items, onManage }: { title: string; hint: string; items: Collaboration[]; onManage: (id: string) => void }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-8">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-neutral-700 dark:text-neutral-200">{title}</h2>
        <span className="text-xs text-neutral-400">{hint}</span>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {items.map((c) => (
          <CollabCard key={c.id} c={c} onManage={onManage} />
        ))}
      </ul>
    </section>
  );
}

export default function CollaboratePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["collaborations"], queryFn: fetchCollaborations });
  const [manageId, setManageId] = useState<string | null>(null);

  const owned = (data ?? []).filter((c) => !c.shared);
  const shared = (data ?? []).filter((c) => c.shared);

  return (
    <main className="w-full animate-fade-scale-in p-4 sm:p-6 lg:p-10">
      <div className="mb-3 flex items-center gap-2 text-sm text-neutral-400">
        <Link href="/dashboard" className="hover:text-neutral-700 dark:hover:text-neutral-200">Studio</Link>
        <span>/</span>
        <span className="text-neutral-600 dark:text-neutral-300">Collaboration</span>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-3 text-3xl tracking-tight">
            <span className="h-7 w-1.5 rounded-sm bg-cerion-accent" aria-hidden />
            <span className="font-display">Collaboration</span>
          </h1>
          <p className="mt-2 max-w-xl text-sm text-neutral-500">
            Shared workspaces where your team renders, reviews and approves together — in real time, with live cursors and presence.
          </p>
        </div>
        {/* Role legend */}
        <div className="flex shrink-0 gap-4 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900">
          <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300"><Pencil className="h-3.5 w-3.5 text-cerion-accent" /> Can edit</span>
          <span className="inline-flex items-center gap-1.5 text-neutral-600 dark:text-neutral-300"><Eye className="h-3.5 w-3.5 text-neutral-400" /> Can view</span>
        </div>
      </div>

      {isLoading ? (
        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl border border-neutral-200 bg-neutral-100 dark:border-neutral-800 dark:bg-neutral-800/50" />
          ))}
        </div>
      ) : error ? (
        <p className="mt-10 text-sm text-red-600">Couldn&apos;t load collaborations.</p>
      ) : !data || data.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-neutral-300 bg-white p-14 text-center dark:border-neutral-700 dark:bg-neutral-900">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-cerion-accent/10">
            <Users className="h-7 w-7 text-cerion-accent" />
          </span>
          <p className="mt-4 text-base font-medium text-neutral-800 dark:text-neutral-100">No shared projects yet</p>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-neutral-500">
            Open any project and hit <span className="font-medium text-neutral-700 dark:text-neutral-300">Share</span> to invite teammates as editors or viewers — they&apos;ll show up here.
          </p>
          <Link
            href="/dashboard"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-cerion-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark"
          >
            Go to your projects
          </Link>
        </div>
      ) : (
        <>
          <Section title="Shared with you" hint={`${shared.length} project${shared.length === 1 ? "" : "s"}`} items={shared} onManage={setManageId} />
          <Section title="Your shared projects" hint={`${owned.length} project${owned.length === 1 ? "" : "s"}`} items={owned} onManage={setManageId} />
        </>
      )}

      {manageId && <CollaboratorsModal projectId={manageId} onClose={() => setManageId(null)} />}
    </main>
  );
}
