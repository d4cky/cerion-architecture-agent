"use client";
/* eslint-disable react-hooks/set-state-in-effect -- intentional mount guard */

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { RenderVersion } from "@/lib/db/types";
import { CompareSlider, type CompareFitMode, type CompareZoomMode } from "@/components/canvas/CompareSlider";
import { CompareVersionPicker } from "@/components/canvas/CompareVersionPicker";
import { VersionNameEditor } from "@/components/canvas/VersionNameEditor";
import { ImageAnalysisPanel } from "@/components/canvas/ImageAnalysisPanel";
import { useCompareImagePreload } from "@/hooks/useCompareImagePreload";

function FitModeButton({
  active,
  label,
  onClick,
  disabled = false,
  title,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`min-h-[30px] rounded-lg px-2.5 text-xs font-medium transition-colors ${
        active
          ? "bg-white text-neutral-950"
          : "border border-white/15 bg-white/5 text-white/70 hover:bg-white/10"
      } disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/5`}
    >
      {label}
    </button>
  );
}

function ComparePromptBlock({ text }: { text: string | null }) {
  return (
    <div className="min-h-0">
      <div className="rounded-lg border border-white/10 bg-white/5 p-2.5">
        <p className="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-white/80">
          {text ?? "No prompt"}
        </p>
      </div>
    </div>
  );
}

function ComparePanel({
  heading,
  version,
  fallback,
  showPrompt,
  onTogglePrompt,
  onRenameVersion,
}: {
  heading: string;
  version: RenderVersion;
  fallback: string;
  showPrompt: boolean;
  onTogglePrompt: () => void;
  onRenameVersion: (versionId: string, title: string) => Promise<void>;
}) {
  return (
    <div className="space-y-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/50">{heading}</p>
      <VersionNameEditor
        theme="dark"
        versionId={version.id}
        title={version.title}
        fallback={fallback}
        onRename={onRenameVersion}
      />
      {version.signedUrl && (
        <ImageAnalysisPanel current={version} signedUrl={version.signedUrl} theme="dark" />
      )}
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-medium uppercase tracking-[0.1em] text-white/40">Prompt</p>
        <button
          type="button"
          onClick={onTogglePrompt}
          className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-medium text-white/70 transition-colors hover:bg-white/10"
        >
          {showPrompt ? "Hide" : "Show"}
        </button>
      </div>
      {showPrompt && <ComparePromptBlock text={version.feedback_text} />}
    </div>
  );
}

// Full-screen compare: photos on top, names + prompts in a strip beneath.
export function CompareViewer({
  left,
  right,
  pickerOptions,
  leftId,
  rightId,
  onLeftChange,
  onRightChange,
  position,
  onPositionChange,
  fitMode,
  onFitModeChange,
  zoomMode,
  onZoomModeChange,
  aspectMismatch,
  leftNameFallback,
  rightNameFallback,
  onRenameVersion,
  onClose,
}: {
  left: RenderVersion;
  right: RenderVersion;
  pickerOptions: { id: string; label: string }[];
  leftId: string;
  rightId: string;
  onLeftChange: (id: string) => void;
  onRightChange: (id: string) => void;
  position: number;
  onPositionChange: (n: number) => void;
  fitMode: CompareFitMode;
  onFitModeChange: (mode: CompareFitMode) => void;
  zoomMode: CompareZoomMode;
  onZoomModeChange: (mode: CompareZoomMode) => void;
  aspectMismatch: boolean;
  leftNameFallback: string;
  rightNameFallback: string;
  onRenameVersion: (versionId: string, title: string) => Promise<void>;
  onClose: () => void;
}) {
  const preloadUrls = [left.signedUrl, right.signedUrl].filter((u): u is string => !!u);
  useCompareImagePreload(preloadUrls);

  const isSideBySide = fitMode === "side-by-side";
  const handleClose = useCallback(() => onClose(), [onClose]);
  const [mounted, setMounted] = useState(false);
  const [showPrompt, setShowPrompt] = useState(true);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") handleClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [handleClose]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="compare-modal fixed inset-0 z-[200] flex flex-col bg-black"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Compare versions"
    >
      <div className="flex h-full min-h-0 flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
          <p className="text-sm font-semibold text-white">Compare photos</p>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg bg-white px-3 py-2 text-xs font-semibold text-neutral-950 hover:bg-neutral-100"
          >
            Close
          </button>
        </div>

        <div className="relative z-[60] shrink-0 space-y-2 border-b border-white/10 bg-black px-4 py-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <CompareVersionPicker side="left" value={leftId} options={pickerOptions} onChange={onLeftChange} />
            <CompareVersionPicker side="right" value={rightId} options={pickerOptions} onChange={onRightChange} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/35">View</span>
            <FitModeButton
              active={!isSideBySide}
              label="Slider"
              disabled={aspectMismatch}
              title={aspectMismatch ? "Slider needs two versions with the same aspect ratio" : undefined}
              onClick={() => onFitModeChange("contain")}
            />
            <FitModeButton active={isSideBySide} label="Side by side" onClick={() => onFitModeChange("side-by-side")} />
            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/35">Zoom</span>
            <FitModeButton active={zoomMode === "independent"} label="Independent" onClick={() => onZoomModeChange("independent")} />
            <FitModeButton active={zoomMode === "linked"} label="Linked" onClick={() => onZoomModeChange("linked")} />
          </div>
          {aspectMismatch && (
            <p className="text-[10px] text-amber-200/80">
              Different aspect ratios — showing side by side. Pick two versions with the same ratio to use the slider.
            </p>
          )}
        </div>

        {/* Photo viewer on top; the editable info for each side sits directly beneath it. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="relative min-h-0 flex-1 overflow-hidden p-3">
            <CompareSlider
              left={left}
              right={right}
              leftLabel="Left"
              rightLabel="Right"
              position={position}
              onPositionChange={onPositionChange}
              fitMode={fitMode}
              zoomMode={zoomMode}
              maxHeight="100%"
              fillContainer
              className="h-full w-full"
              zoomable
            />
          </div>

          <div className="max-h-[34vh] shrink-0 overflow-y-auto overscroll-contain border-t border-white/10 bg-neutral-950">
            <div className="grid gap-x-6 gap-y-4 px-4 py-4 sm:grid-cols-2">
              <ComparePanel heading="Left" version={left} fallback={leftNameFallback} showPrompt={showPrompt} onTogglePrompt={() => setShowPrompt((v) => !v)} onRenameVersion={onRenameVersion} />
              <ComparePanel heading="Right" version={right} fallback={rightNameFallback} showPrompt={showPrompt} onTogglePrompt={() => setShowPrompt((v) => !v)} onRenameVersion={onRenameVersion} />
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
