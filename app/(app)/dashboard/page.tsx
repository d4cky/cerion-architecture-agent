"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { uploadImageToStorage } from "@/lib/storage/uploadClient";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { ProjectActionsMenu } from "@/components/projects/ProjectActionsMenu";
import { deleteProjectPermanent, restoreProject } from "@/lib/projects/client";
import Link from "next/link";
import { filterAndSortProjects, type ProjectSort } from "@/lib/projects/filterSort";
import type { InputType } from "@/lib/engine/types";
import { WORKFLOW_ORDER, WORKFLOW_MODES, workflowNeedsImage, deriveInputKind } from "@/lib/studio/modeConfig";
import type { RenderItem } from "@/app/api/renders/route";
import { useUsageStatus } from "@/hooks/useUsageStatus";
import { formatCredits } from "@/lib/usage/status";
import { Zap, LayoutGrid, LineChart, Share2, Layers, Search, X, ArrowRight, FolderPlus, Upload, Users, type LucideIcon } from "lucide-react";

interface ProjectRow {
  id: string;
  title: string;
  input_kind: InputType;
  created_at: string;
  deleted_at?: string | null;
  render_versions: [{ count: number }] | [];
  thumbnailUrl?: string;
  shared?: boolean;
}

type DashboardTab = "active" | "trash";

async function fetchProjects(trash: boolean): Promise<ProjectRow[]> {
  const res = await fetch(`/api/projects${trash ? "?trash=1" : ""}`);
  if (!res.ok) throw new Error("failed to load projects");
  const data = (await res.json()) as { projects: ProjectRow[] };
  return data.projects;
}

async function fetchRecentRenders(): Promise<RenderItem[]> {
  const res = await fetch("/api/renders");
  if (!res.ok) throw new Error("failed to load renders");
  return ((await res.json()) as { renders: RenderItem[] }).renders;
}

const TOOLS: { icon: LucideIcon; title: string; desc: string; href: string }[] = [
  { icon: Zap, title: "Batch render", desc: "One brief across many renders", href: "/batch" },
  { icon: LayoutGrid, title: "Presentation boards", desc: "Client-ready PDF boards", href: "/boards" },
  { icon: LineChart, title: "Render insights", desc: "QC, spend & model trends", href: "/insights" },
  { icon: Users, title: "Collaboration", desc: "Shared projects & teammates", href: "/collaborate" },
  { icon: Share2, title: "Team & sharing", desc: "Read-only share links", href: "/team" },
  { icon: Layers, title: "Style library", desc: "Reusable generation presets", href: "/styles" },
];

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function ProjectThumbnail({ project }: { project: ProjectRow }) {
  // The cover tile is the thumbnail (.thumb.jpg); the full image URL isn't sent to this list, so
  // a missing thumb degrades to the branded letter tile rather than a broken image.
  const [thumbFailed, setThumbFailed] = useState(false);
  if (project.thumbnailUrl && !thumbFailed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={project.thumbnailUrl} alt="" loading="lazy" decoding="async" className="aspect-[4/3] w-full object-cover" onError={() => setThumbFailed(true)} />
    );
  }
  const initial = project.title.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className="flex aspect-[4/3] w-full items-center justify-center bg-gradient-to-br from-neutral-100 to-neutral-200 text-2xl font-semibold text-neutral-400">
      {initial}
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const initialTab = searchParams.get("tab") === "trash" ? "trash" : "active";
  const [tab, setTab] = useState<DashboardTab>(initialTab);
  const [showForm, setShowForm] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ProjectSort>("newest");

  const { data: projects, isLoading, error } = useQuery({
    queryKey: ["projects", tab],
    queryFn: () => fetchProjects(tab === "trash"),
  });
  const { data: spend } = useUsageStatus();
  const { data: recentRenders } = useQuery({ queryKey: ["renders"], queryFn: fetchRecentRenders });

  const visibleProjects = useMemo(
    () => filterAndSortProjects(projects ?? [], search, sort),
    [projects, search, sort],
  );

  function switchTab(next: DashboardTab) {
    setTab(next);
    setActionError(null);
    setConfirmDeleteId(null);
    router.replace(next === "trash" ? "/dashboard?tab=trash" : "/dashboard");
  }

  async function handleRestore(projectId: string) {
    setBusyId(projectId);
    setActionError(null);
    try {
      await restoreProject(projectId);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    } catch {
      setActionError("Could not restore project. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function handlePermanentDelete(projectId: string) {
    setBusyId(projectId);
    setActionError(null);
    try {
      await deleteProjectPermanent(projectId);
      setConfirmDeleteId(null);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    } catch {
      setActionError("Could not delete project permanently. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  const projectCount = projects?.length ?? 0;
  const totalRenders = (projects ?? []).reduce((sum, p) => sum + (p.render_versions[0]?.count ?? 0), 0);

  return (
    <main className="mx-auto w-full animate-fade-scale-in p-4 sm:p-6 lg:p-8">
      <div className="mb-7 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl tracking-tight">
            <span className="h-6 w-1.5 rounded-sm bg-cerion-accent" aria-hidden />
            <span className="font-display">Studio</span>
          </h1>
          <p className="mt-1 text-sm text-neutral-500">Your projects, renders, and reusable styles</p>
        </div>
        {tab === "active" && (
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="min-h-[44px] shrink-0 rounded-lg bg-cerion-accent px-5 py-2.5 text-sm font-medium text-white shadow-sm transition-transform hover:bg-cerion-accent-dark active:scale-[0.98]"
          >
            + New project
          </button>
        )}
      </div>

      {tab === "active" && (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Projects" value={projectCount} />
            <StatTile label="Total renders" value={totalRenders} />
            <StatTile
              label="Credits left"
              value={spend ? (spend.credits.remaining === null ? "Unlimited" : spend.credits.remaining.toLocaleString("en-US")) : "—"}
              hint={
                spend
                  ? spend.credits.limit === null
                    ? `${formatCredits(spend.credits.used)} used`
                    : `of ${formatCredits(spend.credits.limit)} · ≈ ${spend.rendersLeft} draft renders`
                  : undefined
              }
              tone={spend && spend.state !== "ok" && spend.state !== "uncapped" ? "danger" : undefined}
            />
            <Link href="/insights" className="keep-dark group rounded-2xl border border-neutral-200 bg-neutral-900 p-4 text-white shadow-sm transition-transform hover:-translate-y-0.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-white/50">Insights</p>
              <p className="mt-1.5 flex items-center gap-1 text-base font-semibold">View trends <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" /></p>
              <p className="mt-0.5 text-[11px] text-white/50">QC · credits · models</p>
            </Link>
          </div>

          {/* Quick-access tools */}
          <div className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {TOOLS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                className="group flex flex-col gap-1.5 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-cerion-accent/40 hover:shadow-md dark:border-neutral-800 dark:bg-neutral-900"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cerion-ink text-white shadow-sm transition-colors group-hover:bg-cerion-accent dark:bg-neutral-100 dark:text-cerion-ink dark:group-hover:bg-cerion-accent dark:group-hover:text-white"><t.icon className="h-[18px] w-[18px]" /></span>
                <span className="mt-1 text-sm font-medium text-neutral-800 dark:text-neutral-100">{t.title}</span>
                <span className="text-[11px] leading-snug text-neutral-500">{t.desc}</span>
              </Link>
            ))}
          </div>

          {recentRenders && recentRenders.length > 0 && (
            <div className="mb-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neutral-700">Recent renders</h2>
                <Link href="/boards" className="text-xs font-medium text-neutral-400 hover:text-neutral-700">Build a board →</Link>
              </div>
              <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
                {recentRenders.slice(0, 12).map((r) => (
                  <Link
                    key={r.id}
                    href={`/projects/${r.projectId}`}
                    title={`${r.title ?? r.projectTitle}`}
                    className="group relative w-40 shrink-0 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={r.thumbUrl ?? r.signedUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="aspect-[4/3] w-full object-cover"
                      onError={(e) => {
                        // A missing thumbnail (e.g. generated before sharp was wired up) shouldn't
                        // show a broken image — fall back to the full render once.
                        const img = e.currentTarget;
                        if (r.signedUrl && img.src !== r.signedUrl) img.src = r.signedUrl;
                      }}
                    />
                    <span className="block truncate px-2.5 py-1.5 text-[11px] text-neutral-500">{r.projectTitle}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <div className="mb-6 flex rounded-xl border border-neutral-200 bg-neutral-100 p-1">
        <button
          type="button"
          onClick={() => switchTab("active")}
          className={`min-h-[40px] flex-1 rounded-lg text-sm font-medium transition-colors ${
            tab === "active" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-700"
          }`}
        >
          All projects
        </button>
        <button
          type="button"
          onClick={() => switchTab("trash")}
          className={`min-h-[40px] flex-1 rounded-lg text-sm font-medium transition-colors ${
            tab === "trash" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-500 hover:text-neutral-700"
          }`}
        >
          Trash
        </button>
      </div>

      {projects && projects.length > 0 && (
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${tab === "trash" ? "trash" : "projects"}…`}
              className="min-h-[44px] w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-9 text-sm outline-none focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as ProjectSort)}
            aria-label="Sort projects"
            className="min-h-[44px] rounded-xl border border-neutral-200 bg-white px-3 text-sm text-neutral-700 outline-none focus:border-neutral-400"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>
      )}

      {actionError && (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{actionError}</p>
      )}

      {showForm && tab === "active" && (
        <NewProjectModal
          onCancel={() => setShowForm(false)}
          onCreated={(id) => {
            queryClient.invalidateQueries({ queryKey: ["projects"] });
            router.push(`/projects/${id}`);
          }}
        />
      )}

      {isLoading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          Could not load projects. Refresh the page to try again.
        </p>
      )}

      {projects && projects.length === 0 && tab === "active" && (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-400">
            <FolderPlus className="h-7 w-7" />
          </div>
          <h2 className="text-lg font-medium text-neutral-800">No projects yet</h2>
          <p className="mt-2 max-w-sm text-sm text-neutral-500">
            Upload a source image and start your first architect revision loop.
          </p>
          <button
            type="button"
            onClick={() => setShowForm(true)}
            className="mt-6 min-h-[44px] rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white active:scale-[0.98]"
          >
            Create your first project
          </button>
        </div>
      )}

      {projects && projects.length === 0 && tab === "trash" && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-12 text-center text-sm text-neutral-500">
          Trash is empty. Projects you delete will appear here until you remove them permanently.
        </div>
      )}

      {projects && projects.length > 0 && visibleProjects.length === 0 && (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-white px-6 py-10 text-center text-sm text-neutral-500">
          No projects match “{search}”.
        </div>
      )}

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visibleProjects.map((p) => {
          const count = p.render_versions[0]?.count ?? 0;
          const dateLabel = tab === "trash" && p.deleted_at
            ? `Deleted ${formatDate(p.deleted_at)}`
            : `Updated ${formatDate(p.created_at)}`;
          const busy = busyId === p.id;

          if (tab === "trash") {
            return (
              <li key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
                <ProjectThumbnail project={p} />
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div>
                    <p className="font-medium text-neutral-900">{p.title}</p>
                    <p className="mt-1 text-xs text-neutral-500">{dateLabel}</p>
                    <p className="mt-1 text-[11px] capitalize text-neutral-400">{p.input_kind.replace(/_/g, " ")}</p>
                  </div>
                  <div className="mt-auto flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRestore(p.id)}
                      className="min-h-[40px] rounded-lg border border-neutral-300 px-3 py-2 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-40"
                    >
                      {busy ? "Working…" : "Restore"}
                    </button>
                    {confirmDeleteId === p.id ? (
                      <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                        <p className="text-xs text-red-800">Delete forever? Images and versions cannot be recovered.</p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handlePermanentDelete(p.id)}
                            className="min-h-[36px] flex-1 rounded-lg bg-red-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                          >
                            Delete permanently
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] rounded-lg border border-red-200 px-2 py-1.5 text-xs text-red-700"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmDeleteId(p.id)}
                        className="min-h-[40px] rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-40"
                      >
                        Delete permanently
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          }

          return (
            <li
              key={p.id}
              className="relative flex flex-col overflow-visible rounded-xl border border-neutral-200 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:border-neutral-300 hover:shadow-md"
            >
              <button
                type="button"
                onClick={() => router.push(`/projects/${p.id}`)}
                className="block w-full overflow-hidden rounded-t-xl text-left active:scale-[0.99]"
              >
                <ProjectThumbnail project={p} />
              </button>
              <div className="relative flex items-start gap-1 overflow-visible p-4 pt-3">
                <button
                  type="button"
                  onClick={() => router.push(`/projects/${p.id}`)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="flex items-center gap-1.5 font-medium text-neutral-900">
                    <span className="truncate">{p.title}</span>
                    {p.shared && (
                      <span className="shrink-0 rounded-full bg-cerion-accent/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-cerion-accent">Shared</span>
                    )}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                    <span>{dateLabel}</span>
                    <span className="rounded-full bg-neutral-100 px-2 py-0.5 font-medium text-neutral-600">
                      {count} version{count !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <span className="mt-1 block text-[11px] capitalize text-neutral-400">
                    {p.input_kind.replace(/_/g, " ")}
                  </span>
                </button>
                <ProjectActionsMenu
                  projectId={p.id}
                  title={p.title}
                  placement="above"
                  onRenamed={() => { void queryClient.invalidateQueries({ queryKey: ["projects"] }); }}
                  onTrashed={() => { void queryClient.invalidateQueries({ queryKey: ["projects"] }); }}
                />
              </div>
            </li>
          );
        })}
      </ul>

    </main>
  );
}

function StatTile({ label, value, hint, tone }: { label: string; value: string | number; hint?: string; tone?: "danger" }) {
  const danger = tone === "danger";
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${danger ? "border-red-200 bg-red-50" : "border-neutral-200 bg-white"}`}>
      <div className="flex items-center justify-between">
        <p className={`text-[11px] font-medium uppercase tracking-wide ${danger ? "text-red-400" : "text-neutral-400"}`}>{label}</p>
        {hint && <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase ${danger ? "bg-red-100 text-red-500" : "bg-neutral-100 text-neutral-400"}`}>{hint}</span>}
      </div>
      <p className={`mt-1.5 text-2xl font-semibold tracking-tight ${danger ? "text-red-700" : "text-neutral-900"}`}>{value}</p>
    </div>
  );
}

function uploadErrorMessage(err: unknown, step: string, hadFile: boolean): string {
  const raw = err instanceof Error ? err.message : "";
  if (step === "sign" || raw.includes("upload URL")) {
    return "We couldn't prepare the upload. Try again in a moment.";
  }
  if (raw.includes("storage") || raw.includes("Upload")) {
    return "The image didn't upload fully. Check your connection and pick the file again.";
  }
  if (raw.includes("enum") || raw.includes("not-null") || raw.includes("violates")) {
    return "Database schema is out of date — a migration needs to be applied. Contact support.";
  }
  if (raw.includes("create project") || raw.includes("Failed to create") || step === "create") {
    return hadFile
      ? "Upload worked, but the project couldn't be created. Try once more."
      : "The project couldn't be created. Try once more.";
  }
  return "Something went wrong — give it another try.";
}

function NewProjectModal({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onCancel]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/50 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="New project"
      onClick={onCancel}
    >
      <div
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl animate-fade-scale-in dark:border-neutral-800 dark:bg-neutral-900"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="overflow-y-auto p-5 sm:p-6">
          <NewProjectForm onCancel={onCancel} onCreated={onCreated} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

function NewProjectForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [inputKind, setInputKind] = useState<InputType>("photoreal_edit");
  const [step, setStep] = useState<"form" | "uploading" | "creating">("form");
  const [fileName, setFileName] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [failedStep, setFailedStep] = useState<"sign" | "upload" | "create">("sign");

  async function handleSubmit() {
    const file = fileRef.current?.files?.[0];
    const needsImage = workflowNeedsImage(inputKind);
    if (needsImage && !file) {
      setFormError("Add a source image to continue.");
      return;
    }
    setFormError(null);
    // Title is optional — default it so creation is never blocked on a name.
    const finalTitle = title.trim() || `Untitled ${WORKFLOW_MODES[inputKind].label.toLowerCase()}`;

    try {
      let sourcePath: string | undefined;

      if (file) {
        setStep("uploading");
        setFailedStep("upload");
        const uploaded = await uploadImageToStorage(file);
        sourcePath = uploaded.path;
      }

      setStep("creating");
      setFailedStep("create");
      const createRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: finalTitle, inputKind, sourcePath }),
      });
      if (!createRes.ok) {
        const body = await createRes.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error ?? "Failed to create project");
      }
      const { project } = (await createRes.json()) as { project: { id: string } };

      onCreated(project.id);
    } catch (e) {
      setFormError(uploadErrorMessage(e, failedStep, !!file));
      setStep("form");
    }
  }

  const busy = step !== "form";

  const needsImage = workflowNeedsImage(inputKind);

  return (
    <div>
      <h2 className="text-base font-semibold">New project</h2>
      <p className="mt-0.5 mb-4 text-xs text-neutral-500">Pick a workflow, or just upload an image and we&apos;ll set it for you.</p>

      <div className="flex flex-col gap-4">
        {/* Workflow selector — architect-facing labels, descriptions inline */}
        <div role="radiogroup" aria-label="Workflow" className="grid gap-2 sm:grid-cols-2">
          {WORKFLOW_ORDER.map((kind) => {
            const mode = WORKFLOW_MODES[kind];
            const active = inputKind === kind;
            return (
              <button
                key={kind}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setInputKind(kind)}
                disabled={busy}
                className={`flex min-h-[44px] flex-col gap-1 rounded-xl border p-3 text-left transition-colors disabled:opacity-50 ${
                  active
                    ? "border-neutral-900 bg-neutral-900 text-white shadow-sm"
                    : "border-neutral-200 bg-white text-neutral-800 hover:border-neutral-400"
                }`}
              >
                <span className="text-sm font-semibold">{mode.label}</span>
                <span className={`text-[11px] leading-snug ${active ? "text-white/70" : "text-neutral-500"}`}>
                  {mode.description}
                </span>
              </button>
            );
          })}
        </div>

        {needsImage && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-neutral-500">
              {inputKind === "lineart_render"
                ? "Sketch / line drawing"
                : inputKind === "massing_render"
                  ? "Massing model / 3D viewport"
                  : "Source image"}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setFileName(file?.name ?? null);
                // Auto-pick a workflow from the upload only while on the default — never override
                // an explicit Render-a-sketch choice.
                if (inputKind === "text_to_image" && file) {
                  setInputKind(deriveInputKind({ hasImage: true }));
                }
              }}
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm font-medium text-neutral-800 transition-colors hover:border-neutral-400 hover:bg-neutral-50 disabled:opacity-40 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100 dark:hover:bg-neutral-700"
              >
                <Upload className="h-4 w-4" />
                {fileName ? "Change file" : "Choose file"}
              </button>
              <span className="min-w-0 flex-1 truncate text-sm text-neutral-500" title={fileName ?? undefined}>
                {fileName ?? "No file chosen"}
              </span>
              {fileName && (
                <button
                  type="button"
                  disabled={busy}
                  aria-label="Remove file"
                  onClick={() => {
                    if (fileRef.current) fileRef.current.value = "";
                    setFileName(null);
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 disabled:opacity-40 dark:hover:bg-neutral-800"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        <input
          type="text"
          placeholder="Project name (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={busy}
          className="min-h-[44px] rounded-lg border border-neutral-300 px-3 py-2 text-sm disabled:bg-neutral-50 disabled:opacity-50"
        />

        {formError && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{formError}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={busy}
            className="min-h-[44px] rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40 active:scale-[0.98] disabled:active:scale-100"
          >
            {step === "uploading" ? "Uploading…" : step === "creating" ? "Creating…" : "Create"}
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="min-h-[44px] rounded-lg border border-neutral-300 px-4 py-2 text-sm disabled:opacity-40 active:scale-[0.98]"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
