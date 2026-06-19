"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X, Sliders, Spline, Droplets, Scissors, Download, Save, GitCompareArrows, Loader2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { RENDERS_BUCKET } from "@/lib/storage";
import { EditorRenderer } from "@/lib/editor/render";
import { defaultRecipe, isIdentityRecipe, parseRecipe } from "@/lib/editor/recipe";
import { maskToDataUrl, isMaskEmpty, featherCanvas, maskCoverage } from "@/lib/editor/mask";
import type { EditRecipe } from "@/lib/editor/types";
import { useHistory } from "@/hooks/useHistory";
import { downloadImage } from "@/components/canvas/ImageLightbox";
import { AdjustmentsPanel } from "./AdjustmentsPanel";
import { CurvesEditor } from "./CurvesEditor";
import { HslPanel } from "./HslPanel";
import { MaskCanvas } from "./MaskCanvas";
import { Histogram } from "./Histogram";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { EditorSlider } from "./EditorSlider";
import { EDITOR_PRESETS } from "./presets";

type Tab = "adjust" | "curves" | "hsl" | "mask";

// Pull a human-readable message out of a failed API response.
async function readErr(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return typeof j?.error === "string" ? j.error : `${res.status}`;
  } catch {
    return `${res.status}`;
  }
}

export function ImageEditorModal({
  imageUrl,
  projectId,
  parentVersionId,
  initialRecipe,
  onClose,
  onSaved,
}: {
  imageUrl: string;
  projectId: string;
  parentVersionId?: string;
  initialRecipe?: unknown;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("adjust");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [compareUrl, setCompareUrl] = useState<string | null>(null);
  const [thumb, setThumb] = useState<ImageData | null>(null);
  const [coverage, setCoverage] = useState(0);
  const [loaded, setLoaded] = useState<{ img: HTMLImageElement; w: number; h: number } | null>(null);

  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<EditorRenderer | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const rafRef = useRef<number>(0);

  const recipe = useHistory<EditRecipe>(
    initialRecipe ? parseRecipe(initialRecipe) : defaultRecipe(),
    40,
  );

  // Recompute the histogram from the *current edited output* (downscaled).
  const updateHistogram = useCallback(() => {
    const gl = glCanvasRef.current;
    if (!gl) return;
    const { w, h } = dimsRef.current;
    if (!w || !h) return;
    const tw = 160, th = Math.max(1, Math.round((h / w) * 160));
    const tc = document.createElement("canvas");
    tc.width = tw; tc.height = th;
    const tctx = tc.getContext("2d")!;
    tctx.drawImage(gl, 0, 0, tw, th);
    setThumb(tctx.getImageData(0, 0, tw, th));
  }, []);

  // Throttled WebGL re-render + histogram refresh.
  const scheduleRender = useCallback((r: EditRecipe) => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rendererRef.current?.render(r);
      updateHistogram();
    });
  }, [updateHistogram]);

  // Load source image + boot the renderer.
  useEffect(() => {
    let disposed = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (disposed || !glCanvasRef.current) return;
      const w = img.naturalWidth, h = img.naturalHeight;
      dimsRef.current = { w, h };
      setLoaded({ img, w, h });
      try {
        rendererRef.current = new EditorRenderer(glCanvasRef.current, img, w, h);
        rendererRef.current.render(recipe.present);
        setReady(true);
        updateHistogram();
      } catch (e) {
        setError((e as Error).message);
      }
    };
    img.onerror = () => setError("Failed to load image (CORS?)");
    img.src = imageUrl;
    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
      rendererRef.current?.dispose();
      rendererRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl]);

  // Re-render whenever the recipe changes (compare view uses a frozen snapshot,
  // so we skip live rendering while it's open).
  useEffect(() => {
    if (ready && !compareUrl) scheduleRender(recipe.present);
  }, [recipe.present, ready, compareUrl, scheduleRender]);

  // Keyboard: Esc to close, Cmd/Ctrl+Z undo, +Shift redo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) recipe.redo();
        else recipe.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, recipe]);

  // Push the (optionally feathered) mask canvas into the renderer.
  const applyMaskTexture = useCallback((canvas: HTMLCanvasElement | null, feather: number) => {
    if (!canvas) {
      rendererRef.current?.setMask(null);
      return;
    }
    rendererRef.current?.setMask(feather > 0 ? featherCanvas(canvas, feather) : canvas);
  }, []);

  // Mask painter emits its canvas; sync into the renderer + recipe metadata.
  const onMaskUpdate = useCallback((canvas: HTMLCanvasElement | null) => {
    maskCanvasRef.current = canvas;
    const { w, h } = dimsRef.current;
    const data = canvas ? canvas.getContext("2d")!.getImageData(0, 0, w, h) : null;
    const empty = !data || isMaskEmpty(data);
    setCoverage(data ? maskCoverage(data) : 0);
    const feather = recipe.present.mask?.feather ?? 0;
    applyMaskTexture(empty ? null : canvas, feather);
    recipe.replace({
      ...recipe.present,
      mask: empty
        ? null
        : { dataUrl: "", width: w, height: h, invert: recipe.present.mask?.invert ?? false, feather },
    });
    if (!compareUrl) scheduleRender(recipe.present);
  }, [recipe, applyMaskTexture, compareUrl, scheduleRender]);

  const setRecipe = (patch: Partial<EditRecipe>, commit: boolean) => {
    const next = { ...recipe.present, ...patch };
    if (commit) recipe.push(next);
    else recipe.replace(next);
  };

  // Update mask metadata (invert/feather) + re-sync the renderer texture/preview.
  const setMaskField = (patch: { invert?: boolean; feather?: number }) => {
    if (!recipe.present.mask) return;
    const mask = { ...recipe.present.mask, ...patch };
    recipe.push({ ...recipe.present, mask });
    applyMaskTexture(maskCanvasRef.current, mask.feather);
    if (!compareUrl) scheduleRender({ ...recipe.present, mask });
  };

  async function handleSave() {
    if (!rendererRef.current) return;
    setSaving(true);
    setError(null);
    try {
      // Bake a *downscaled* mask into the recipe (the flattened pixels already
      // carry the precise selection; this keeps the JSON small enough to store).
      let outRecipe = recipe.present;
      if (maskCanvasRef.current && outRecipe.mask) {
        outRecipe = {
          ...outRecipe,
          mask: { ...outRecipe.mask, dataUrl: maskToDataUrl(maskCanvasRef.current, outRecipe.mask.feather, 1024) },
        };
      }
      rendererRef.current.render(outRecipe);
      // JPEG keeps even 4K exports comfortably under the upload size limit.
      const blob = await rendererRef.current.toBlob("image/jpeg", 0.92);
      const file = new File([blob], "edited.jpg", { type: "image/jpeg" });

      const signRes = await fetch("/api/uploads/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
      });
      if (!signRes.ok) throw new Error(`Upload URL failed: ${await readErr(signRes)}`);
      const { path, token } = (await signRes.json()) as { path: string; token: string };

      const supabase = createClient();
      const { error: upErr } = await supabase.storage
        .from(RENDERS_BUCKET)
        .uploadToSignedUrl(path, token, file, { contentType: file.type });
      if (upErr) throw new Error(`Upload failed: ${upErr.message}`);

      const dlRes = await fetch("/api/uploads/signed-download", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path }),
      });
      if (!dlRes.ok) throw new Error(`Sign download failed: ${await readErr(dlRes)}`);
      const { signedUrl } = (await dlRes.json()) as { signedUrl: string };

      const rec = await fetch("/api/versions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          parentVersionId,
          instruction: "Image editor adjustments",
          modelUsed: "editor",
          qcScore: 1,
          falImageUrl: signedUrl,
          costUsd: 0,
          passedThreshold: true,
          source: "revise",
          isWinner: false,
          editRecipe: outRecipe,
        }),
      });
      if (!rec.ok) throw new Error(`Save failed: ${await readErr(rec)}`);
      onSaved?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload() {
    if (!rendererRef.current) return;
    rendererRef.current.render(recipe.present);
    const blob = await rendererRef.current.toBlob("image/png");
    const url = URL.createObjectURL(blob);
    await downloadImage(url, "edited.png");
    URL.revokeObjectURL(url);
  }

  const dirty = !isIdentityRecipe(recipe.present);
  const TABS: { key: Tab; label: string; icon: typeof Sliders }[] = [
    { key: "adjust", label: "Basic", icon: Sliders },
    { key: "curves", label: "Curves", icon: Spline },
    { key: "hsl", label: "Color HSL", icon: Droplets },
    { key: "mask", label: "Mask", icon: Scissors },
  ];

  const body = (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-neutral-100">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Sliders className="h-4 w-4 text-blue-400" />
          Image Editor
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (compareUrl) { setCompareUrl(null); return; }
              if (!rendererRef.current) return;
              rendererRef.current.render(recipe.present);
              setCompareUrl(rendererRef.current.toDataURL("image/png"));
            }}
            disabled={!dirty || !ready}
            className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs disabled:opacity-40 ${
              compareUrl ? "border-blue-500 bg-blue-600/20 text-blue-300" : "border-neutral-700 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            {compareUrl ? "Exit compare" : "Compare"}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!ready}
            className="flex items-center gap-1.5 rounded-md border border-neutral-700 px-2.5 py-1.5 text-xs text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" /> Export
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!ready || saving || !dirty}
            className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save as version
          </button>
          <button type="button" onClick={onClose} className="ml-1 rounded-md p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Preview */}
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_center,#1a1a1a,#0a0a0a)] p-4">
          {error && (
            <div className="absolute left-1/2 top-4 -translate-x-1/2 rounded-md bg-red-900/80 px-3 py-1.5 text-xs text-red-100">
              {error}
            </div>
          )}
          {!ready && !error && (
            <Loader2 className="h-6 w-6 animate-spin text-neutral-500" />
          )}
          {/* Before/after wipe (overrides everything while active) */}
          {ready && compareUrl && (
            <div className="h-full w-full">
              <BeforeAfterSlider beforeUrl={imageUrl} afterUrl={compareUrl} />
            </div>
          )}
          {/* Mask painter (only on mask tab) */}
          {ready && !compareUrl && tab === "mask" && loaded && (
            <div className="h-full w-full max-w-3xl">
              <MaskCanvas
                image={loaded.img}
                width={loaded.w}
                height={loaded.h}
                onMaskUpdate={onMaskUpdate}
              />
            </div>
          )}
          {/* WebGL preview (hidden, not unmounted, on mask/compare to keep GL alive) */}
          <canvas
            ref={glCanvasRef}
            className={`max-h-full max-w-full object-contain shadow-2xl ${tab === "mask" || compareUrl ? "hidden" : ""}`}
            style={{ imageRendering: "auto" }}
          />
        </div>

        {/* Right rail */}
        <aside className="flex w-[320px] shrink-0 flex-col border-l border-neutral-800">
          <div className="flex border-b border-neutral-800">
            {TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] transition-colors ${
                    tab === t.key ? "bg-neutral-900 text-blue-400" : "text-neutral-500 hover:text-neutral-300"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab !== "mask" && (
              <div className="mb-4">
                <Histogram thumb={thumb} />
              </div>
            )}

            {tab === "adjust" && (
              <>
                <div className="mb-4">
                  <p className="mb-1.5 text-[11px] font-medium text-neutral-400">Presets</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {EDITOR_PRESETS.map((p) => (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => setRecipe({ adjustments: { ...recipe.present.adjustments, ...p.adjustments } }, true)}
                        className="rounded-md border border-neutral-700 px-2 py-1.5 text-[11px] text-neutral-300 hover:border-blue-500 hover:text-white"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
                <AdjustmentsPanel
                  value={recipe.present.adjustments}
                  onChange={(adjustments) => setRecipe({ adjustments }, false)}
                  onCommit={() => recipe.push(recipe.present)}
                />
              </>
            )}
            {tab === "curves" && (
              <CurvesEditor
                value={recipe.present.curves}
                onChange={(curves) => setRecipe({ curves }, false)}
                onCommit={() => recipe.push(recipe.present)}
              />
            )}
            {tab === "hsl" && (
              <HslPanel
                value={recipe.present.hsl}
                onChange={(hsl) => setRecipe({ hsl }, false)}
                onCommit={() => recipe.push(recipe.present)}
              />
            )}
            {tab === "mask" && (
              <div className="space-y-4 text-xs">
                <p className="text-neutral-400">
                  Paint a selection on the canvas to confine every adjustment to that region.
                </p>

                {/* Coverage readout */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-neutral-400">
                    <span>Selection coverage</span>
                    <span className="tabular-nums text-neutral-200">{Math.round(coverage * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
                    <div className="h-full rounded-full bg-blue-500 transition-all" style={{ width: `${Math.round(coverage * 100)}%` }} />
                  </div>
                </div>

                {/* Scope: inside vs outside (shader-level invert) */}
                <div>
                  <p className="mb-1.5 text-[11px] font-medium text-neutral-400">Apply edits to</p>
                  <div className="flex rounded-lg border border-neutral-700 p-0.5">
                    {([["inside", false], ["outside", true]] as const).map(([label, inv]) => (
                      <button
                        key={label}
                        type="button"
                        disabled={!recipe.present.mask}
                        onClick={() => setMaskField({ invert: inv })}
                        className={`flex-1 rounded-md py-1.5 text-[11px] capitalize transition-colors disabled:opacity-40 ${
                          (recipe.present.mask?.invert ?? false) === inv && recipe.present.mask
                            ? "bg-blue-600 text-white"
                            : "text-neutral-400 hover:text-neutral-200"
                        }`}
                      >
                        {label} selection
                      </button>
                    ))}
                  </div>
                </div>

                {/* Feather */}
                <EditorSlider
                  label="Feather edge"
                  value={recipe.present.mask?.feather ?? 0}
                  min={0}
                  max={100}
                  defaultValue={0}
                  onChange={(feather) => setMaskField({ feather })}
                />

                <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-2.5 text-[11px] text-neutral-500">
                  {recipe.present.mask ? (
                    <>Selection active — Basic, Curves and HSL now affect only the {recipe.present.mask.invert ? "unselected" : "selected"} area. Saved with the recipe so it can drive inpainting later.</>
                  ) : (
                    <>No selection yet. Use the Brush or Polygon tools above the canvas. Without a selection, edits apply to the whole image.</>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-neutral-800 px-4 py-2 text-[11px] text-neutral-500">
            <button onClick={() => recipe.reset(defaultRecipe())} className="hover:text-neutral-300">Reset all</button>
            <div className="flex gap-3">
              <button onClick={recipe.undo} disabled={!recipe.canUndo} className="disabled:opacity-30 hover:text-neutral-300">Undo</button>
              <button onClick={recipe.redo} disabled={!recipe.canRedo} className="disabled:opacity-30 hover:text-neutral-300">Redo</button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(body, document.body);
}
