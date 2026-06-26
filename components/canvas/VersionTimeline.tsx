"use client";
/* eslint-disable react-hooks/set-state-in-effect -- intentional compare-pair reset / fit-mode sync effects */

import { useEffect, useMemo, useRef, useState } from "react";
import type { RenderVersion } from "@/lib/db/types";
import { CompareViewer } from "@/components/canvas/CompareViewer";
import { VersionNameEditor } from "@/components/canvas/VersionNameEditor";
import { versionAuthor } from "@/lib/versions/attribution";
import { formatQcScore } from "@/lib/ui/formatNumber";
import { RotateCcw } from "lucide-react";
import { useAspectMismatch, type CompareFitMode, type CompareZoomMode } from "@/components/canvas/CompareSlider";

type TreeNode = { version: RenderVersion; children: TreeNode[] }

// When N siblings share a batch_id, collapse them under a cluster label.
interface BatchCluster {
  batchId: string;
  nodes: TreeNode[];
};

function isBaseVersion(version: RenderVersion) {
  return version.parent_id === null && version.feedback_text === null;
}

function buildTree(versions: RenderVersion[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  for (const v of versions) nodes.set(v.id, { version: v, children: [] });

  const roots: TreeNode[] = [];
  for (const v of versions) {
    const node = nodes.get(v.id)!;
    if (v.parent_id && nodes.has(v.parent_id)) {
      nodes.get(v.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function shortModelName(id: string | null): string {
  if (!id) return "model";
  if (id.includes("seedream")) return "Seedream";
  if (id.includes("nano-banana-pro")) return "Nano";
  if (id.includes("flux-control-lora-canny")) return "Lines";
  if (id.includes("flux-control-lora-depth")) return "Depth";
  if (id.includes("flux-lora-fill")) return "Fill";
  return id.split("/").pop() ?? id;
}

function versionLabel(v: RenderVersion, index: number): string {
  if (isBaseVersion(v)) return "Base";
  if (v.source === "final") return `v${index}`;
  if (v.source === "compare") {
    const name = shortModelName(v.model_used);
    return v.is_winner ? `${name} ✓` : name;
  }
  return `v${index}`;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return (
    d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) +
    " · " +
    d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
  );
}

// Colour-coded by lineage: compare = violet, batch = sky, final = amber, base/revise =
// neutral, and the currently-selected node pops in the brand orange.
function sourceBorderCls(v: RenderVersion, isCurrent: boolean): string {
  if (isCurrent) return "border-cerion-accent bg-cerion-accent text-white shadow-sm shadow-cerion-accent/20";
  if (v.source === "compare") return "border-violet-300 bg-violet-50 text-violet-900 hover:border-violet-400 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-200";
  if (v.source === "board")   return "border-sky-300 bg-sky-50 text-sky-900 hover:border-sky-400 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-200";
  if (v.source === "final")   return "border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-400 dark:border-amber-400/40 dark:bg-amber-500/15 dark:text-amber-100";
  return "border-neutral-300 bg-white text-neutral-800 hover:border-neutral-400 dark:border-neutral-700 dark:bg-[#2a2a2a] dark:text-neutral-100";
}

function VersionChip({
  version,
  index,
  currentId,
  onSelect,
  onRenameVersion,
  compact,
}: {
  version: RenderVersion;
  index: number;
  currentId?: string;
  onSelect: (id: string) => void;
  onRenameVersion?: (versionId: string, title: string) => Promise<void>;
  compact?: boolean;
}) {
  const [showInfo, setShowInfo] = useState(false);
  const isCurrent  = version.id === currentId;
  const isApproved = version.status === "approved";
  const scoreLabel = formatQcScore(version.qc_score);
  const isBase     = isBaseVersion(version);
  const label      = versionLabel(version, index);

  // Compact variant (mobile horizontal scroll): no 3-dot, just the chip.
  if (compact) {
    return (
      <button
        type="button"
        onClick={() => onSelect(version.id)}
        title={version.feedback_text ?? "original"}
        className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors active:scale-[0.98] min-h-[44px] min-w-[4.5rem] ${sourceBorderCls(version, isCurrent)}`}
      >
        {isBase
          ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cerion-accent/60" />
          : <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              version.status === "approved" ? "bg-emerald-400" :
              version.status === "failed"   ? "bg-red-400"     :
              "bg-neutral-300"
            }`} />
        }
        <span className="flex-1 truncate font-medium">{label}</span>
        {isApproved && <span className={isCurrent ? "text-emerald-300" : "text-emerald-600"}>✓</span>}
      </button>
    );
  }

  // Desktop: chip + 3-dot detail button (shown on hover).
  return (
    <div className="group">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={() => onSelect(version.id)}
          className={`flex flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors active:scale-[0.98] ${sourceBorderCls(version, isCurrent)}`}
        >
          {isBase
            ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-cerion-accent/60" />
            : <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                version.status === "approved" ? "bg-emerald-400" :
                version.status === "failed"   ? "bg-red-400"     :
                "bg-neutral-300"
              }`} />
          }
          <span className="flex-1 truncate font-medium">{label}</span>
          {isBase     && <span className={isCurrent ? "text-cerion-accent"     : "text-cerion-accent"    }>source</span>}
          {isApproved && <span className={isCurrent ? "text-emerald-300" : "text-emerald-600"}>✓</span>}
        </button>

        {/* 3-dot info button — visible on hover or when panel is open */}
        {!isBase && (
          <button
            type="button"
            onClick={() => setShowInfo((v) => !v)}
            title="Version details"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600 ${
              showInfo ? "bg-neutral-100 text-neutral-600" : "opacity-0 group-hover:opacity-100"
            }`}
          >
            ···
          </button>
        )}
      </div>

      {/* Detail panel — expands inline below the chip */}
      {showInfo && (
        <div className="mb-1 mt-0.5 rounded-lg border border-neutral-100 bg-white px-3 py-2.5 text-[11px] shadow-sm dark:border-neutral-700 dark:bg-neutral-900">
          {onRenameVersion && (
            <div className="mb-2.5">
              <VersionNameEditor
                versionId={version.id}
                title={version.title}
                fallback={label}
                onRename={onRenameVersion}
              />
            </div>
          )}
          {/* Author attribution — who created this render + when */}
          {(() => {
            const author = versionAuthor(version);
            return (
              <div className="mb-1.5 flex items-center gap-2">
                {author ? (
                  <span style={{ backgroundColor: author.color }} className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-semibold text-white">
                    {author.initials}
                  </span>
                ) : (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-neutral-200 text-[9px] font-semibold text-neutral-500 dark:bg-neutral-700">?</span>
                )}
                <span className="min-w-0 truncate font-medium text-neutral-500 dark:text-neutral-300">
                  {author ? author.name : "Unknown"} · {formatDate(version.created_at)}
                </span>
              </div>
            );
          })()}
          {version.feedback_text ? (
            <p className="break-words leading-relaxed text-neutral-700 dark:text-neutral-200">{version.feedback_text}</p>
          ) : (
            <p className="italic text-neutral-400">No prompt</p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-neutral-400">
            {version.model_used && <span>{shortModelName(version.model_used)}</span>}
            {scoreLabel && <span>QC {scoreLabel}</span>}
            <span className="capitalize">{version.resolution}</span>
            {version.source !== "revise" && <span className="capitalize">{version.source}</span>}
          </div>
          {/* Restore: make this version the working one (the canvas + next generation branch from it) */}
          {!isCurrent && (
            <button
              type="button"
              onClick={() => { onSelect(version.id); setShowInfo(false); }}
              className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-700 transition-colors hover:border-cerion-accent/50 hover:text-cerion-accent dark:border-neutral-700 dark:text-neutral-200"
            >
              <RotateCcw className="h-3 w-3" /> Restore this version
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// Group sibling nodes by batch_id; non-batch nodes returned as-is.
function groupSiblings(nodes: TreeNode[]): Array<TreeNode | BatchCluster> {
  const result: Array<TreeNode | BatchCluster> = [];
  const seen = new Map<string, BatchCluster>();
  for (const node of nodes) {
    const bid = node.version.batch_id;
    if (bid) {
      const cluster = seen.get(bid);
      if (cluster) {
        cluster.nodes.push(node);
      } else {
        const c: BatchCluster = { batchId: bid, nodes: [node] };
        seen.set(bid, c);
        result.push(c);
      }
    } else {
      result.push(node);
    }
  }
  return result;
}

function BatchClusterBlock({
  cluster,
  depth,
  indexById,
  currentId,
  onSelect,
  onRenameVersion,
}: {
  cluster: BatchCluster;
  depth: number;
  indexById: Map<string, number>;
  currentId?: string;
  onSelect: (id: string) => void;
  onRenameVersion?: (versionId: string, title: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(true);
  const hasChildren = cluster.nodes.some((n) => n.children.length > 0);
  const isCompare = cluster.nodes[0]?.version.source === "compare";
  // Compare clusters read violet, batch clusters read sky — matching the chip colours.
  const clusterDotCls = isCompare ? "bg-violet-500" : "bg-sky-500";
  const clusterBorderCls = isCompare
    ? "border-violet-400/50 bg-violet-500/10 text-violet-700 hover:border-violet-400 dark:text-violet-200"
    : "border-sky-400/50 bg-sky-500/10 text-sky-700 hover:border-sky-400 dark:text-sky-200";
  return (
    <li className={depth > 0 ? "ml-3 border-l border-neutral-200 pl-2 dark:border-neutral-700" : ""}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`mb-1 flex w-full items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1.5 text-left text-[10px] font-medium ${clusterBorderCls}`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${clusterDotCls}`} />
        <span className="flex-1">
          {isCompare ? "⇄ Compare" : "⊞ Batch"} · {cluster.nodes.length} {isCompare ? "models" : "cards"}
        </span>
        <span>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <ul className="space-y-1">
          {cluster.nodes.map((node) => (
            <TreeBranch
              key={node.version.id}
              node={node}
              depth={depth + 1}
              indexById={indexById}
              currentId={currentId}
              onSelect={onSelect}
              onRenameVersion={onRenameVersion}
            />
          ))}
          {hasChildren && null /* children rendered inside each TreeBranch */}
        </ul>
      )}
    </li>
  );
}

function TreeBranch({
  node,
  depth,
  indexById,
  currentId,
  onSelect,
  onRenameVersion,
}: {
  node: TreeNode;
  depth: number;
  indexById: Map<string, number>;
  currentId?: string;
  onSelect: (id: string) => void;
  onRenameVersion?: (versionId: string, title: string) => Promise<void>;
}) {
  const idx = indexById.get(node.version.id) ?? 0;
  const grouped = groupSiblings(node.children);
  return (
    <li className={depth > 0 ? "ml-3 border-l border-neutral-200 pl-2 dark:border-neutral-700" : ""}>
      <VersionChip version={node.version} index={idx} currentId={currentId} onSelect={onSelect} onRenameVersion={onRenameVersion} />
      {grouped.length > 0 && (
        <ul className="mt-1 space-y-1">
          {grouped.map((item) =>
            "batchId" in item ? (
              <BatchClusterBlock
                key={item.batchId}
                cluster={item}
                depth={depth + 1}
                indexById={indexById}
                currentId={currentId}
                onSelect={onSelect}
                onRenameVersion={onRenameVersion}
              />
            ) : (
              <TreeBranch
                key={item.version.id}
                node={item}
                depth={depth + 1}
                indexById={indexById}
                currentId={currentId}
                onSelect={onSelect}
                onRenameVersion={onRenameVersion}
              />
            ),
          )}
        </ul>
      )}
    </li>
  );
}

function compareOptionLabel(v: RenderVersion, index: number): string {
  const model = shortModelName(v.model_used);
  const qcLabel = formatQcScore(v.qc_score);
  const qc = qcLabel ? ` · QC ${qcLabel}` : "";
  if (v.source === "compare") return `${model}${v.is_winner ? " ✓" : ""}${qc}`;
  if (v.title) return `${v.title} · ${model}${qc}`;
  return `v${index}${qc}`;
}

function defaultComparePair(
  comparable: RenderVersion[],
  currentId?: string,
): { leftId: string; rightId: string } {
  const current = comparable.find((v) => v.id === currentId) ?? comparable[comparable.length - 1];
  const parent = current.parent_id ? comparable.find((v) => v.id === current.parent_id) : undefined;
  const fallback = comparable.find((v) => v.id !== current.id) ?? comparable[0];
  return { leftId: current.id, rightId: (parent ?? fallback).id };
}

// "Compare versions" card + the full-screen viewer it opens.
function ComparePanel({
  versions,
  currentId,
  onRenameVersion,
}: {
  versions: RenderVersion[];
  currentId?: string;
  onRenameVersion: (versionId: string, title: string) => Promise<void>;
}) {
  const comparable = versions.filter((v) => v.signedUrl && !isBaseVersion(v));
  const defaults = useMemo(() => (comparable.length >= 2 ? defaultComparePair(comparable, currentId) : { leftId: "", rightId: "" }), [comparable, currentId]);
  const [leftId, setLeftId] = useState(defaults.leftId);
  const [rightId, setRightId] = useState(defaults.rightId);
  const [position, setPosition] = useState(50);
  const [fitMode, setFitMode] = useState<CompareFitMode>("contain");
  const [zoomMode, setZoomMode] = useState<CompareZoomMode>("independent");
  const [viewerOpen, setViewerOpen] = useState(false);
  const userPickedFit = useRef(false);

  const indexById = useMemo(() => new Map(versions.map((v, i) => [v.id, i])), [versions]);
  const pickerOptions = useMemo(
    () => comparable.map((v) => ({ id: v.id, label: compareOptionLabel(v, indexById.get(v.id) ?? 0) })),
    [comparable, indexById],
  );

  const left = comparable.find((v) => v.id === leftId) ?? comparable[0];
  const right = comparable.find((v) => v.id === rightId) ?? comparable[1] ?? comparable[0];
  const aspectMismatch = useAspectMismatch(left?.id ?? "", left?.signedUrl, right?.id ?? "", right?.signedUrl);

  useEffect(() => {
    setLeftId(defaults.leftId);
    setRightId(defaults.rightId);
  }, [defaults.leftId, defaults.rightId]);

  // Slider only works for matching aspect ratios; different ratios always go side by side.
  useEffect(() => {
    if (aspectMismatch) { setFitMode("side-by-side"); return; }
    if (userPickedFit.current) return;
    setFitMode("contain");
  }, [leftId, rightId, aspectMismatch]);

  if (comparable.length < 2 || !left || !right) return null;

  // A small cover preview — use the thumbnail (falls back to full for legacy renders) to avoid
  // pulling a full-res image just for a 96px-tall teaser.
  const preview = comparable.find((v) => v.id === currentId) ?? comparable[comparable.length - 1];
  const previewUrl = preview?.thumbUrl ?? preview?.signedUrl;

  return (
    <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
      <p className="mb-2 text-xs font-medium text-neutral-600">Compare versions</p>
      <button
        type="button"
        onClick={() => setViewerOpen(true)}
        className="group relative w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-900 text-left transition-colors hover:border-neutral-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/20"
        aria-label="Open compare viewer"
      >
        {previewUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={previewUrl} alt="" loading="lazy" decoding="async" className="h-24 w-full object-cover opacity-50 transition-opacity group-hover:opacity-40" draggable={false} />
        ) : (
          <div className="flex h-24 items-center justify-center bg-neutral-800 text-2xl text-white/30">⇄</div>
        )}
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/35 transition-colors group-hover:bg-black/45">
          <span className="text-lg text-white/90">⇄</span>
          <span className="rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">Open compare viewer</span>
        </div>
      </button>

      {viewerOpen && (
        <CompareViewer
          left={left}
          right={right}
          pickerOptions={pickerOptions}
          leftId={leftId}
          rightId={rightId}
          onLeftChange={setLeftId}
          onRightChange={setRightId}
          position={position}
          onPositionChange={setPosition}
          fitMode={fitMode}
          onFitModeChange={(m) => { userPickedFit.current = true; setFitMode(m); }}
          zoomMode={zoomMode}
          onZoomModeChange={setZoomMode}
          aspectMismatch={aspectMismatch}
          leftNameFallback={`v${indexById.get(left.id) ?? 0}`}
          rightNameFallback={`v${indexById.get(right.id) ?? 0}`}
          onRenameVersion={onRenameVersion}
          onClose={() => setViewerOpen(false)}
        />
      )}
    </div>
  );
}

// Branch tree from parent_id; compact sidebar, horizontal chips below lg.
export function VersionTimeline({
  versions,
  currentId,
  onSelect,
  onRenameVersion,
}: {
  versions: RenderVersion[];
  currentId?: string;
  onSelect: (id: string) => void;
  onRenameVersion?: (versionId: string, title: string) => Promise<void>;
}) {
  if (versions.length === 0) return null;

  const tree = buildTree(versions);
  const generatedVersions = versions.filter((v) => !isBaseVersion(v));
  const indexById = new Map(generatedVersions.map((v, i) => [v.id, i + 1]));
  const flat = versions.map((v, i) => ({ v, i }));
  const approvedCount = generatedVersions.filter((v) => v.status === "approved").length;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-neutral-500">Version control</p>
          <p className="mt-0.5 text-[10px] text-neutral-400">Base image + generated revisions</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-cerion-accent/10 px-2.5 py-0.5 text-[10px] font-semibold text-cerion-accent">
          {generatedVersions.length} generated
          {approvedCount > 0 && <span className="text-emerald-600 dark:text-emerald-400">· {approvedCount} ✓</span>}
        </span>
      </div>

      {/* Mobile / tablet: horizontal scroll chips */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:hidden">
        {flat.map(({ v, i }) => (
          <VersionChip
            key={v.id}
            version={v}
            index={i}
            currentId={currentId}
            onSelect={onSelect}
            compact
          />
        ))}
      </div>

      {/* Desktop: branch tree */}
      <ul className="hidden space-y-1 lg:block">
        {groupSiblings(tree).map((item) =>
          "batchId" in item ? (
            <BatchClusterBlock
              key={item.batchId}
              cluster={item}
              depth={0}
              indexById={indexById}
              currentId={currentId}
              onSelect={onSelect}
              onRenameVersion={onRenameVersion}
            />
          ) : (
            <TreeBranch
              key={item.version.id}
              node={item}
              depth={0}
              indexById={indexById}
              currentId={currentId}
              onSelect={onSelect}
              onRenameVersion={onRenameVersion}
            />
          ),
        )}
      </ul>

      {onRenameVersion && (
        <ComparePanel versions={versions} currentId={currentId} onRenameVersion={onRenameVersion} />
      )}
    </div>
  );
}
