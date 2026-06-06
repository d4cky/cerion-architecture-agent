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

function versionLabel(v: RenderVersion, index: number) {
  if (isBaseVersion(v)) return "Base image";
  // Compare-run candidates: show model name so the cluster is scannable at a glance.
  if (v.source === "compare") {
    const name = shortModelName(v.model_used);
    return v.is_winner ? `${name} ✓` : name;
  }
  const short = v.feedback_text?.slice(0, 28);
  return short ? `v${index} · ${short}${v.feedback_text!.length > 28 ? "…" : ""}` : `v${index}`;
}

function sourceBorderCls(v: RenderVersion, isCurrent: boolean): string {
  if (isCurrent) return "border-neutral-900 bg-neutral-900 text-white shadow-sm";
  if (v.source === "compare") return "border-cyan-200 bg-cyan-50 text-neutral-800 hover:border-cyan-300";
  if (v.source === "board")   return "border-violet-200 bg-violet-50 text-neutral-800 hover:border-violet-300";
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
  const isCurrent = version.id === currentId;
  const isApproved = version.status === "approved";
  const score = version.qc_score;
  const isBase = isBaseVersion(version);

  return (
    <button
      type="button"
      onClick={() => onSelect(version.id)}
      title={version.feedback_text ?? "original"}
      className={`group flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors active:scale-[0.98] ${
        sourceBorderCls(version, isCurrent)
      } ${compact ? "min-h-[44px] min-w-[4.5rem]" : "w-full"}`}
    >
      {/* Quality dot — base image is neutral; generated versions reflect QC. */}
      {isBase ? (
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
      ) : typeof score === "number" && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            score >= 0.75 ? "bg-emerald-400" : "bg-amber-400"
          }`}
        />
      )}
      <span className="flex-1 truncate font-medium">{versionLabel(version, index)}</span>
      {isBase && (
        <span className={isCurrent ? "text-sky-200" : "text-sky-600"}>
          source
        </span>
      )}
      {isApproved && <span className={isCurrent ? "text-emerald-300" : "text-emerald-600"}>✓</span>}
    </button>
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
  const clusterDotCls = isCompare ? "bg-cyan-400" : "bg-violet-400";
  const clusterBorderCls = isCompare
    ? "border-cyan-200 bg-cyan-50/60 hover:border-cyan-300"
    : "border-violet-200 bg-violet-50/60 hover:border-violet-300";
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
    </div>
  );
}
