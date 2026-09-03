"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, Pencil, Users } from "lucide-react";
import { ProjectActionsMenu } from "@/components/projects/ProjectActionsMenu";
import dynamic from "next/dynamic";

// Heavy (canvas mask/curve/render). Only mounts when the editor is opened, so keep it
// out of the initial project-page bundle.
const ImageEditorModal = dynamic(
  () => import("@/components/editor/ImageEditorModal").then((m) => m.ImageEditorModal),
  { ssr: false },
);
const CollaboratorsModal = dynamic(() => import("@/components/projects/CollaboratorsModal"), { ssr: false });
import { deleteProjectPermanent, restoreProject } from "@/lib/projects/client";
import { useGenerateLoop } from "@/hooks/useGenerateLoop";
import { RenderViewport } from "@/components/canvas/RenderViewport";
import { GenerationStudioPanel, type StudioGenerateOptions } from "@/components/canvas/GenerationStudioPanel";
import { useProjectCollab } from "@/hooks/useProjectCollab";
import PresenceBar from "@/components/projects/PresenceBar";
import LiveCursors from "@/components/projects/LiveCursors";
const CommentLayer = dynamic(() => import("@/components/projects/CommentLayer"), { ssr: false });
import { VersionTimeline } from "@/components/canvas/VersionTimeline";
import { ProjectCanvasSkeleton } from "@/components/canvas/ProjectCanvasSkeleton";
import { GenerationAlerts, QcSoftBanner } from "@/components/canvas/GenerationAlerts";
import { BUILD_SHA_SHORT } from "@/lib/buildInfo";
import type { SpendStatus } from "@/app/api/spend/route";

const TIER_LABEL: Record<SpendStatus["tier"], string> = { trial: "Trial", paid: "Paid", admin: "Admin" };

/** Colour the budget badge by how much of today's cap is used: orange ≥80%, red at/over cap. */
function spendBadgeClass(s: SpendStatus): string {
  if (s.cap === null || s.cap <= 0) return "border-cerion-accent/25 bg-cerion-accent/10 text-cerion-accent";
  const pct = s.todaySpend / s.cap;
  if (pct >= 1) return "border-red-300 bg-red-50 text-red-600 dark:border-red-900 dark:bg-red-950 dark:text-red-400";
  if (pct >= 0.8) return "border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-900 dark:bg-orange-950 dark:text-orange-400";
  return "border-cerion-accent/25 bg-cerion-accent/10 text-cerion-accent";
}
import { shouldRefetchOnImageError } from "@/lib/imageRefetch";
import { fetchVersionTitle } from "@/lib/title/fetchVersionTitle";
import type { Project, RenderVersion } from "@/lib/db/types";
import type { InputType } from "@/lib/engine/types";

type ProjectRole = "owner" | "editor" | "viewer";
async function fetchProject(id: string): Promise<{ project: Project; versions: RenderVersion[]; myRole?: ProjectRole }> {
  const res = await fetch(`/api/projects/${id}`);
  if (!res.ok) throw new Error("failed to load project");
  return res.json();
}

function isBaseVersion(version: RenderVersion) {
  return version.parent_id === null && version.feedback_text === null;
}

// 4K enhance polling cadence: a clarity upscale lands in ~1–4 min, so poll every 3s
// for up to ~6 min before giving up. Each poll is a short request — nothing blocks.
const FINAL_POLL_MS = 3000;
const FINAL_MAX_POLLS = 120;

async function errorReason(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: unknown; detail?: string };
  return typeof body.error === "string" ? body.error : body.detail ?? `request failed (${res.status})`;
}

function effectiveInputKind(projectKind: InputType, current?: RenderVersion): InputType {
  if (current && !isBaseVersion(current) && current.signedUrl) return "photoreal_edit";
  return projectKind;
}

function patchVersionTitle(
  queryClient: ReturnType<typeof useQueryClient>,
  projectId: string,
  versionId: string,
  title: string,
) {
  queryClient.setQueryData<{ project: Project; versions: RenderVersion[] }>(
    ["project", projectId],
    (old) => {
      if (!old) return old;
      return {
        ...old,
        versions: old.versions.map((v) => (v.id === versionId ? { ...v, title } : v)),
      };
    },
  );
}

export default function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => fetchProject(projectId),
  });

  // Live budget for the header badge — today's spend vs the user's tier cap (same numbers
  // the fal proxy enforces). Refetches periodically and whenever the window regains focus.
  const { data: spend } = useQuery<SpendStatus>({
    queryKey: ["spend"],
    queryFn: async () => {
      const res = await fetch("/api/spend");
      if (!res.ok) throw new Error("Could not load spend");
      return (await res.json()) as SpendStatus;
    },
    refetchInterval: 30_000,
  });

  const [currentId, setCurrentId] = useState<string | undefined>();
  const [sidebarTab, setSidebarTab] = useState<"create" | "history">("create");
  const [approving, setApproving] = useState(false);
  const [renderingFinal, setRenderingFinal] = useState(false);
  const [renderFinalError, setRenderFinalError] = useState<string | null>(null);
  const [qcWarnVersionId, setQcWarnVersionId] = useState<string | null>(null);
  const [projectActionBusy, setProjectActionBusy] = useState(false);
  const [projectActionError, setProjectActionError] = useState<string | null>(null);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);
  const lastInstructionRef = useRef<string>("");
  // Remember the exact controls + resolution of the last run so "Try again" retries
  // the SAME generator/model, not the default cheapest one.
  const lastControlsRef = useRef<StudioGenerateOptions | undefined>(undefined);
  const lastResolutionRef = useRef<"draft" | "final">("draft");

  const versions = data?.versions ?? [];
  const generatedVersions = versions.filter((v) => !isBaseVersion(v));
  const current = versions.find((v) => v.id === currentId) ?? versions[versions.length - 1];

  // Fetch AI title for the current version (retries while server generates in background).
  useEffect(() => {
    if (!current || isBaseVersion(current) || current.title) return;
    let cancelled = false;
    void (async () => {
      const title = await fetchVersionTitle(current.id);
      if (!cancelled && title) patchVersionTitle(queryClient, projectId, current.id, title);
    })();
    return () => {
      cancelled = true;
    };
  }, [current?.id, current?.title, projectId, queryClient]);

  const projectInputKind = data?.project.input_kind ?? "photoreal_edit";
  const activeInputKind = effectiveInputKind(projectInputKind, current);

  const { generate, status, candidates, error, removeCandidate } = useGenerateLoop(
    projectId,
    activeInputKind,
  );

  // A broken image used to refetch the entire project, which storms the UI and starves the
  // save request mid-generation — see shouldRefetchOnImageError.
  const lastImgErrorRefetchRef = useRef(0);
  const handleImageError = useCallback(() => {
    const now = Date.now();
    if (!shouldRefetchOnImageError({
      isGenerating: status === "generating",
      lastRefetchAt: lastImgErrorRefetchRef.current,
      now,
    })) return;
    lastImgErrorRefetchRef.current = now;
    void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
  }, [status, queryClient, projectId]);

  async function runGenerate(
    instruction: string,
    resolution: "draft" | "final" = "draft",
    controls?: StudioGenerateOptions,
    overrides?: { parentVersionId?: string; sourceImageUrl?: string; source?: "revise" | "board" | "compare" | "final" },
  ) {
    lastInstructionRef.current = instruction;
    lastControlsRef.current = controls;
    lastResolutionRef.current = resolution;
    const result = await generate({
      parentVersionId: overrides?.parentVersionId ?? current?.id,
      sourceImageUrl: overrides?.sourceImageUrl ?? current?.signedUrl,
      instruction,
      resolution,
      mode: controls?.mode,
      aspectRatio: controls?.aspectRatio,
      seedreamSize: controls?.seedreamSize,
      models: controls?.models,
      geometryLock: controls?.geometryLock,
      compile: controls?.compile,
      // Hand the current version's instruction to the compiler for material continuity.
      projectContext: controls?.compile ? current?.feedback_text ?? undefined : undefined,
      maskDataUrl: controls?.maskDataUrl,
      maskSize: controls?.maskSize,
      bestOf: controls?.bestOf,
      referenceImageUrls: controls?.referenceImageUrls,
      appendResults: controls?.appendResults,
      generatorId: controls?.generatorId,
      batchId: controls?.batchId,
      generatorLabel: controls?.generatorLabel,
      source: overrides?.source,
    });
    // Board runs (generatorId set) keep their parent stable — don't advance the viewport
    // or the version tree anchor while Generate All is running multiple cards.
    if (result?.version?.id && !controls?.generatorId) {
      setCurrentId(result.version.id);
      setSidebarTab("history");
      broadcastSync(); // tell collaborators a new render landed so their view refreshes
      if (result.passedThreshold === false) setQcWarnVersionId(result.version.id);
      else if (result.passedThreshold === true) setQcWarnVersionId(null);
      // Title generates server-side after save; poll until it lands in the cache.
      void fetchVersionTitle(result.version.id, { retries: 5 }).then((title) => {
        if (title) patchVersionTitle(queryClient, projectId, result.version!.id, title);
      });
    }
    return result;
  }

  async function handleGenerate(instruction: string, controls: StudioGenerateOptions) {
    return await runGenerate(instruction, "draft", controls);
  }

  async function handleRenameVersion(versionId: string, title: string) {
    const res = await fetch(`/api/versions/${versionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    if (!res.ok) throw new Error("rename failed");
    patchVersionTitle(queryClient, projectId, versionId, title);
  }

  async function handleApprove() {
    if (!current) return;
    setApproving(true);
    try {
      const res = await fetch(`/api/versions/${current.id}/approve`, { method: "POST" });
      if (!res.ok) throw new Error("approve_failed");
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
    } finally {
      setApproving(false);
    }
  }

  async function handleRenderFinal() {
    if (!current || !current.feedback_text || renderingFinal) return;
    const sourceId = current.id;
    setRenderingFinal(true);
    setRenderFinalError(null);
    try {
      // 1. Submit the upscale to fal's queue (returns fast, doesn't hold a function open).
      const submitRes = await fetch(`/api/versions/${sourceId}/enhance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId }),
      });
      if (!submitRes.ok) throw new Error(await errorReason(submitRes));
      const { requestId, modelId } = (await submitRes.json()) as { requestId: string; modelId: string };

      // 2. Poll the result route until the render lands. Each poll is a short request, so
      //    nothing blocks on a long-running serverless function regardless of plan limits.
      let version: RenderVersion | null = null;
      for (let i = 0; i < FINAL_MAX_POLLS; i++) {
        await new Promise((r) => setTimeout(r, FINAL_POLL_MS));
        const pollRes = await fetch(`/api/versions/${sourceId}/enhance/result`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ projectId, requestId, modelId }),
        });
        if (!pollRes.ok) throw new Error(await errorReason(pollRes));
        const data = (await pollRes.json()) as { state: "pending" | "done" | "error"; error?: string } & Partial<RenderVersion>;
        if (data.state === "done") { version = data as RenderVersion; break; }
        if (data.state === "error") throw new Error(data.error ?? "4K render failed");
        // state === "pending" → keep polling
      }
      if (!version) throw new Error("Timed out waiting for the 4K render");

      // The result is the authoritative inserted row with a fresh signedUrl — seed the
      // cache directly so it paints immediately, no full project refetch needed.
      const ready = version;
      queryClient.setQueryData<{ project: Project; versions: RenderVersion[] }>(["project", projectId], (old) => {
        if (!old) return old;
        return { ...old, versions: [...old.versions.filter((v) => v.id !== ready.id), ready] };
      });
      setCurrentId(ready.id);
      setSidebarTab("history");
    } catch (e) {
      setRenderFinalError(e instanceof Error ? e.message : "4K render failed");
    } finally {
      setRenderingFinal(false);
    }
  }

  function handleRetry() {
    const instruction = lastInstructionRef.current || current?.feedback_text;
    if (instruction) void runGenerate(instruction, lastResolutionRef.current, lastControlsRef.current);
  }

  const isTrashed = !!data?.project.deleted_at;
  const isGenerating = status === "generating";
  // Viewers get a read-only project: no generate/edit/approve. Owners + editors can edit.
  const myRole: ProjectRole = data?.myRole ?? "owner";
  const canEdit = myRole !== "viewer";
  const canApprove = canEdit && !isTrashed && !!current && current.status !== "approved" && !isGenerating;
  const canRenderFinal =
    canEdit &&
    !isTrashed &&
    !!current &&
    !isBaseVersion(current) &&
    !!current.feedback_text &&
    current.source !== "final" &&
    current.resolution !== "final" &&
    !isGenerating;
  const isApproved = current?.status === "approved";
  const showQcBanner = !!current && qcWarnVersionId === current.id;
  const [showPrompt, setShowPrompt] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  // Realtime collaboration: presence + live cursors + a sync ping so a teammate's new
  // render appears here without a manual refresh.
  const [commentMode, setCommentMode] = useState(false);
  const presenceActivity = editorOpen ? "editing" : status === "generating" ? "generating" : "viewing";
  const { users: presentUsers, cursors, selfEmail, sendCursor, broadcastSync } = useProjectCollab(
    projectId,
    presenceActivity,
    () => {
      // A teammate changed something — refresh both the renders and the comment pins.
      void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      void queryClient.invalidateQueries({ queryKey: ["comments"] });
    },
  );
  async function handleRestoreFromTrash() {
    setProjectActionBusy(true);
    setProjectActionError(null);
    try {
      await restoreProject(projectId);
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] });
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
    } catch {
      setProjectActionError("Could not restore project.");
    } finally {
      setProjectActionBusy(false);
    }
  }

  async function handlePermanentDelete() {
    setProjectActionBusy(true);
    setProjectActionError(null);
    try {
      await deleteProjectPermanent(projectId);
      await queryClient.invalidateQueries({ queryKey: ["projects"] });
      router.push("/dashboard?tab=trash");
    } catch {
      setProjectActionError("Could not delete project permanently.");
    } finally {
      setProjectActionBusy(false);
      setConfirmPermanentDelete(false);
    }
  }

  if (isLoading || !data) return <ProjectCanvasSkeleton />;

  return (
    <main className="min-h-screen animate-fade-scale-in bg-neutral-50">
      <nav className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/90 backdrop-blur dark:border-neutral-800/80 dark:bg-[rgba(31,31,31,0.9)]">
        <div className="mx-auto flex max-w-none items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Link
              href="/dashboard"
              className="shrink-0 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-300 hover:bg-neutral-50"
            >
              ← Dashboard
            </Link>
            <div className="flex min-w-0 items-center gap-1">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-neutral-950">{data.project.title}</p>
                <p className="text-xs capitalize text-neutral-500">{data.project.input_kind.replace(/_/g, " ")}</p>
              </div>
              {!isTrashed && (
                <ProjectActionsMenu
                  projectId={projectId}
                  title={data.project.title}
                  disabled={projectActionBusy}
                  onRenamed={(nextTitle) => {
                    queryClient.setQueryData<{ project: Project; versions: RenderVersion[] }>(
                      ["project", projectId],
                      (old) => (old ? { ...old, project: { ...old.project, title: nextTitle } } : old),
                    );
                    void queryClient.invalidateQueries({ queryKey: ["projects"] });
                  }}
                  onTrashed={() => {
                    void queryClient.invalidateQueries({ queryKey: ["projects"] });
                    router.push("/dashboard?tab=trash");
                  }}
                />
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 text-xs">
            {spend && (
              <span
                className={`hidden rounded-full border px-3 py-1.5 font-medium sm:inline-flex ${spendBadgeClass(spend)}`}
                title={
                  spend.cap == null
                    ? "Admin — unlimited daily budget"
                    : `Spent $${(spend.todaySpend ?? 0).toFixed(2)} of $${spend.cap.toFixed(2)} today (UTC reset)`
                }
              >
                {spend.cap === null ? "Unlimited" : `$${(spend.remaining ?? 0).toFixed(2)} left today`}
              </span>
            )}
            <span className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 font-medium text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
              {spend ? TIER_LABEL[spend.tier] : "—"}
            </span>
            <span
              className="hidden rounded-full border border-neutral-100 bg-neutral-50 px-2 py-1 font-mono text-[10px] text-neutral-400 lg:inline"
              title={`Build ${BUILD_SHA_SHORT}`}
            >
              {BUILD_SHA_SHORT}
            </span>
          </div>
        </div>
      </nav>

      {isTrashed && (
        <div className="border-b border-amber-200 bg-amber-50">
          <div className="mx-auto flex max-w-none flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <p className="text-sm text-amber-900">
              This project is in trash. Restore it to keep editing, or delete it permanently.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={projectActionBusy}
                onClick={() => void handleRestoreFromTrash()}
                className="min-h-[36px] rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
              >
                Restore
              </button>
              {!confirmPermanentDelete ? (
                <button
                  type="button"
                  disabled={projectActionBusy}
                  onClick={() => setConfirmPermanentDelete(true)}
                  className="min-h-[36px] rounded-lg border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  Delete permanently
                </button>
              ) : (
                <button
                  type="button"
                  disabled={projectActionBusy}
                  onClick={() => void handlePermanentDelete()}
                  className="min-h-[36px] rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-40"
                >
                  Confirm delete forever
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {projectActionError && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-center text-sm text-red-800 sm:px-6 lg:px-8">
          {projectActionError}
        </div>
      )}

      <div className="mx-auto grid max-w-none gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_480px] lg:items-start lg:gap-6 lg:px-8">
        <section className="flex min-w-0 flex-col gap-4">
          <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-[0.16em] text-neutral-400">Preview</p>
              <h1 className="truncate text-lg font-semibold tracking-tight text-neutral-950">
                {(current && !isBaseVersion(current) ? current.title : null) ?? data.project.title}
              </h1>
              {current?.feedback_text && !isBaseVersion(current) && (
                <div className="mt-1">
                  <button
                    type="button"
                    onClick={() => setShowPrompt((v) => !v)}
                    className="text-left text-xs font-medium text-neutral-400 transition-colors hover:text-neutral-600"
                  >
                    {showPrompt ? "Hide instruction" : "Show instruction"}
                  </button>
                  {showPrompt && (
                    <p className="mt-1 text-sm leading-relaxed text-neutral-500">{current.feedback_text}</p>
                  )}
                </div>
              )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <PresenceBar users={presentUsers} />
                <button
                  type="button"
                  onClick={() => setCollabOpen(true)}
                  className="flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:border-cerion-accent/50 active:scale-[0.98]"
                >
                  <Users className="h-4 w-4" /> Share
                </button>
                {current?.signedUrl && !isTrashed && (
                  <button
                    type="button"
                    onClick={() => setCommentMode((v) => !v)}
                    aria-pressed={commentMode}
                    className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors active:scale-[0.98] ${
                      commentMode
                        ? "border-cerion-accent bg-cerion-accent text-white"
                        : "border-neutral-300 bg-white text-neutral-700 hover:border-cerion-accent/50"
                    }`}
                  >
                    <MessageSquare className="h-4 w-4" /> {commentMode ? "Click to pin" : "Comment"}
                  </button>
                )}
                {canEdit && current?.signedUrl && !isTrashed && (
                  <button
                    type="button"
                    onClick={() => setEditorOpen(true)}
                    className="flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:border-neutral-400 active:scale-[0.98]"
                  >
                    <Pencil className="h-4 w-4" /> Edit
                  </button>
                )}
              </div>
            </div>
            <div className="relative">
              <RenderViewport
                current={current}
                status={status}
                onImageError={handleImageError}
                onPointerImageMove={sendCursor}
                overlay={(view) => (
                  <>
                    {current && !isBaseVersion(current) && current.signedUrl && (
                      <CommentLayer
                        versionId={current.id}
                        commentMode={commentMode}
                        onExitCommentMode={() => setCommentMode(false)}
                        viewer={{ email: selfEmail, isOwner: myRole === "owner" }}
                        onChanged={broadcastSync}
                        scale={view.scale}
                        offset={view.offset}
                      />
                    )}
                    <LiveCursors cursors={cursors} scale={view.scale} offset={view.offset} />
                  </>
                )}
              />
            </div>
          </div>

          <GenerationAlerts status={status} error={error} onRetry={handleRetry} />
          <QcSoftBanner show={showQcBanner} />

          <div className="sticky bottom-0 z-10 flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm lg:static">
            <p className="text-xs font-medium text-neutral-500">
              {isTrashed
                ? "Restore this project from trash to approve drafts or generate new versions."
                : isApproved
                  ? "Approved — this render now counts toward your practice's style model. Render a final high-res version when ready."
                  : "Approve the drafts you'd stand behind — they train your practice's style model. Enhancing to 4K approves too."}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={!canApprove || approving}
                onClick={handleApprove}
                className="min-h-[44px] flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-medium transition-colors hover:border-neutral-400 active:scale-[0.98] disabled:opacity-40"
              >
                {approving ? "Approving…" : isApproved ? "Approved ✓" : "Approve draft"}
              </button>
              <button
                type="button"
                disabled={!canRenderFinal || isGenerating || renderingFinal}
                onClick={handleRenderFinal}
                className="min-h-[44px] flex-1 rounded-xl bg-cerion-accent px-3 py-2 text-sm font-medium text-white hover:bg-cerion-accent-dark active:scale-[0.98] disabled:opacity-40"
              >
                {renderingFinal ? "Rendering 4K… (up to a few min)" : "Enhance to 4K"}
              </button>
            </div>
            {renderFinalError && (
              <p className="mt-2 text-xs text-red-600">4K render failed: {renderFinalError}</p>
            )}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col gap-0 lg:max-h-[calc(100vh-5.5rem)] lg:overflow-hidden">
          <div className="mb-4 flex rounded-xl border border-neutral-200 bg-neutral-100 p-1">
            <button
              type="button"
              onClick={() => setSidebarTab("create")}
              className={`min-h-[40px] flex-1 rounded-lg text-sm font-medium transition-colors ${
                sidebarTab === "create"
                  ? "bg-white text-neutral-900 shadow-sm"
                  : "text-neutral-500 hover:text-neutral-700"
              }`}
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("history")}
              className={`min-h-[40px] flex-1 rounded-lg text-sm font-medium transition-colors ${
                sidebarTab === "history"
                  ? "bg-white text-neutral-900 shadow-sm"
                  : "text-neutral-500 hover:text-neutral-700"
              }`}
            >
              History
              {generatedVersions.length > 0 && (
                <span className="ml-1.5 rounded-full bg-neutral-200 px-1.5 py-0.5 text-[10px] font-semibold">
                  {generatedVersions.length}
                </span>
              )}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto lg:pr-1">
            {/* Both panels stay mounted — toggling visibility preserves in-progress generator
                config across Create/History switches (and the auto-switch to History on generate). */}
            <div className={sidebarTab === "create" ? "" : "hidden"}>
              {!canEdit && (
                <div className="mb-3 rounded-xl border border-cerion-accent/30 bg-cerion-accent/10 px-3 py-2 text-xs font-medium text-cerion-accent">
                  You have viewer access — you can browse renders but not generate or edit.
                </div>
              )}
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
                <GenerationStudioPanel
                  disabled={isGenerating || isTrashed || !canEdit}
                  inputKind={activeInputKind}
                  hasSourceImage={!!current?.signedUrl}
                  candidates={candidates}
                  status={status}
                  currentPrompt={current?.feedback_text}
                  suggestedModelId={current?.model_used}
                  onDeleteCandidate={removeCandidate}
                  onSubmit={handleGenerate}
                />
              </div>
            </div>
            <div className={sidebarTab === "history" ? "" : "hidden"}>
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm sm:p-5">
                <VersionTimeline versions={versions} currentId={current?.id} onSelect={setCurrentId} onRenameVersion={handleRenameVersion} />
                <p className="mt-4 text-center text-[11px] text-neutral-400">
                  Select a version to preview it on the left
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {editorOpen && current?.signedUrl && (
        <ImageEditorModal
          imageUrl={current.signedUrl}
          projectId={projectId}
          parentVersionId={current.id}
          initialRecipe={current.edit_recipe}
          onClose={() => setEditorOpen(false)}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ["project", projectId] });
          }}
          onGenerativeFill={async ({ maskDataUrl, maskSize, prompt }) => {
            setEditorOpen(false);
            await runGenerate(
              prompt,
              "draft",
              { maskDataUrl, maskSize, geometryLock: true },
              { parentVersionId: current.id, sourceImageUrl: current.signedUrl, source: "revise" },
            );
          }}
        />
      )}

      {collabOpen && <CollaboratorsModal projectId={projectId} onClose={() => setCollabOpen(false)} />}
    </main>
  );
}
