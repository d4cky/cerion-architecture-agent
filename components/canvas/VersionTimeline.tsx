"use client";

import { useState } from "react";
import type { RenderVersion } from "@/lib/db/types";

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
  return id.split("/").pop() ?? id;
}

function versionLabel(v: RenderVersion, index: number): string {
  if (isBaseVersion(v)) return "Base";
  if (v.title) return v.title;
  if (v.source === "final") return `v${index} ⬆`;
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

function sourceBorderCls(v: RenderVersion, isCurrent: boolean): string {
  if (isCurrent) return "border-neutral-900 bg-neutral-900 text-white shadow-sm";
  if (v.source === "compare") return "border-blue-200 bg-blue-50 text-neutral-800 hover:border-blue-300";
  if (v.source === "board")   return "border-neutral-200 bg-neutral-50 text-neutral-800 hover:border-neutral-300";
  if (v.source === "final")   return "border-amber-200 bg-amber-50 text-neutral-800 hover:border-amber-300";
  return "border-neutral-300 bg-white text-neutral-800 hover:border-neutral-400";
}

function VersionChip({
  version,
  index,
  currentId,
  onSelect,
  compact,
}: {
  version: RenderVersion;
  index: number;
  currentId?: string;
  onSelect: (id: string) => void;
  compact?: boolean;
}) {
  const [showInfo, setShowInfo] = useState(false);
  const isCurrent  = version.id === currentId;
  const isApproved = version.status === "approved";
  const score      = version.qc_score;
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
          ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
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
            ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
            : <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                version.status === "approved" ? "bg-emerald-400" :
                version.status === "failed"   ? "bg-red-400"     :
                "bg-neutral-300"
              }`} />
          }
          <span className="flex-1 truncate font-medium">{label}</span>
          {isBase     && <span className={isCurrent ? "text-sky-200"     : "text-sky-600"    }>source</span>}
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
        <div className="mb-1 mt-0.5 rounded-lg border border-neutral-100 bg-white px-3 py-2.5 text-[11px] shadow-sm">
          <p className="mb-1.5 font-medium text-neutral-400">{formatDate(version.created_at)}</p>
          {version.feedback_text ? (
            <p className="break-words leading-relaxed text-neutral-700">{version.feedback_text}</p>
          ) : (
            <p className="italic text-neutral-400">No prompt</p>
          )}
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-neutral-400">
            {version.model_used && <span>{shortModelName(version.model_used)}</span>}
            {typeof score === "number" && <span>QC {score.toFixed(2)}</span>}
            <span className="capitalize">{version.resolution}</span>
            {version.source !== "revise" && <span className="capitalize">{version.source}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

function ComparePanel({
  versions,
  currentId,
}: {
  versions: RenderVersion[];
  currentId?: string;
}) {
  const comparable = versions.filter((v) => v.signedUrl && !isBaseVersion(v));
  const currentComparable = comparable.find((v) => v.id === currentId);
  const [leftId, setLeftId] = useState(currentComparable?.id ?? comparable[0]?.id ?? "");
  const [rightId, setRightId] = useState(comparable.find((v) => v.id !== (currentComparable?.id ?? comparable[0]?.id))?.id ?? comparable[0]?.id ?? "");
  const [position, setPosition] = useState(50);
  if (comparable.length < 2) return null;

  const left = comparable.find((v) => v.id === leftId) ?? comparable[0];
  const right = comparable.find((v) => v.id === rightId) ?? comparable[1] ?? comparable[0];
  const labelFor = (v: RenderVersion) => versionLabel(v, versions.findIndex((x) => x.id === v.id));

  return (
    <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-3">
      <div className="mb-3 space-y-3">
        <p className="text-xs font-medium text-neutral-600">Compare two versions</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="min-w-0">
            <span className="mb-1 block text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-400">
              Left
            </span>
            <select
              value={left.id}
              onChange={(e) => setLeftId(e.target.value)}
              className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900"
              aria-label="Left version"
            >
              {comparable.map((v) => <option key={v.id} value={v.id}>{labelFor(v)}</option>)}
            </select>
          </label>
          <label className="min-w-0">
            <span className="mb-1 block text-[10px] font-medium uppercase tracking-[0.12em] text-neutral-400">
              Right
            </span>
            <select
              value={right.id}
              onChange={(e) => setRightId(e.target.value)}
              className="h-10 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-900"
              aria-label="Right version"
            >
              {comparable.map((v) => <option key={v.id} value={v.id}>{labelFor(v)}</option>)}
            </select>
          </label>
        </div>
        {currentComparable && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLeftId(currentComparable.id)}
              className="min-h-[32px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
            >
              Put current on left
            </button>
            <button
              type="button"
              onClick={() => setRightId(currentComparable.id)}
              className="min-h-[32px] rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-100"
            >
              Put current on right
            </button>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
        <div className="relative aspect-video select-none bg-neutral-100">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={right.signedUrl}
            alt={labelFor(right)}
            className="absolute inset-0 h-full w-full object-contain"
            draggable={false}
          />
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={left.signedUrl}
              alt={labelFor(left)}
              className="h-full w-full object-contain"
              draggable={false}
            />
          </div>
          <span className="absolute left-2 top-2 rounded bg-white/85 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-700 shadow-sm">
            Left
          </span>
          <span className="absolute right-2 top-2 rounded bg-white/85 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-neutral-700 shadow-sm">
            Right
          </span>
          <div
            className="pointer-events-none absolute inset-y-0 w-px bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
            style={{ left: `${position}%` }}
          />
          <div
            className="pointer-events-none absolute top-1/2 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-neutral-950 text-xs font-semibold text-white shadow"
            style={{ left: `${position}%` }}
          >
            ⇄
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={position}
            onChange={(e) => setPosition(Number(e.target.value))}
            aria-label="Compare image split"
            className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
          />
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-neutral-800">{labelFor(left)}</p>
          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-neutral-500">
            {left.feedback_text ?? "No prompt"}
          </p>
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-medium text-neutral-800">{labelFor(right)}</p>
          <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-neutral-500">
            {right.feedback_text ?? "No prompt"}
          </p>
        </div>
      </div>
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
}: {
  cluster: BatchCluster;
  depth: number;
  indexById: Map<string, number>;
  currentId?: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const hasChildren = cluster.nodes.some((n) => n.children.length > 0);
  const isCompare = cluster.nodes[0]?.version.source === "compare";
  const clusterDotCls = isCompare ? "bg-blue-500" : "bg-neutral-400";
  const clusterBorderCls = isCompare
    ? "border-blue-200 bg-blue-50/60 hover:border-blue-300"
    : "border-neutral-200 bg-neutral-50/80 hover:border-neutral-300";
  return (
    <li className={depth > 0 ? "ml-3 border-l border-neutral-200 pl-2" : ""}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`mb-1 flex w-full items-center gap-1.5 rounded-lg border border-dashed px-2.5 py-1.5 text-left text-[10px] font-medium text-neutral-600 ${clusterBorderCls}`}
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
}: {
  node: TreeNode;
  depth: number;
  indexById: Map<string, number>;
  currentId?: string;
  onSelect: (id: string) => void;
}) {
  const idx = indexById.get(node.version.id) ?? 0;
  const grouped = groupSiblings(node.children);
  return (
    <li className={depth > 0 ? "ml-3 border-l border-neutral-200 pl-2" : ""}>
      <VersionChip version={node.version} index={idx} currentId={currentId} onSelect={onSelect} />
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
              />
            ) : (
              <TreeBranch
                key={item.version.id}
                node={item}
                depth={depth + 1}
                indexById={indexById}
                currentId={currentId}
                onSelect={onSelect}
              />
            ),
          )}
        </ul>
      )}
    </li>
  );
}

// Branch tree from parent_id; compact sidebar, horizontal chips below lg.
export function VersionTimeline({
  versions,
  currentId,
  onSelect,
}: {
  versions: RenderVersion[];
  currentId?: string;
  onSelect: (id: string) => void;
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
        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-500">
          {generatedVersions.length} generated{approvedCount > 0 ? ` · ${approvedCount} ✓` : ""}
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
            />
          ) : (
            <TreeBranch
              key={item.version.id}
              node={item}
              depth={0}
              indexById={indexById}
              currentId={currentId}
              onSelect={onSelect}
            />
          ),
        )}
      </ul>

      <ComparePanel versions={versions} currentId={currentId} />
    </div>
  );
}
