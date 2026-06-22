"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X, Sliders, Spline, Droplets, Scissors, Download, Save, GitCompareArrows, Loader2,
  History as HistoryIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { RENDERS_BUCKET } from "@/lib/storage";
import { EditorRenderer } from "@/lib/editor/render";
import { defaultRecipe, isIdentityRecipe, parseRecipe } from "@/lib/editor/recipe";
import {
  maskToDataUrl, isMaskEmpty, featherCanvas, maskCoverage, compositeLayers, dataUrlToImageData, tintMask,
} from "@/lib/editor/mask";
import type { EditRecipe } from "@/lib/editor/types";
import { useHistory, type HistoryKind } from "@/hooks/useHistory";
import { downloadImage } from "@/components/canvas/ImageLightbox";
import { AdjustmentsPanel } from "./AdjustmentsPanel";
import { CurvesEditor } from "./CurvesEditor";
import { HslPanel } from "./HslPanel";
import { MaskCanvas } from "./MaskCanvas";
import { Histogram } from "./Histogram";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { EditorSlider } from "./EditorSlider";
import { LayersPanel, type EditLayer } from "./LayersPanel";
import { HistoryPanel } from "./HistoryPanel";
import { EDITOR_PRESETS } from "./presets";

type Tab = "adjust" | "curves" | "hsl" | "mask" | "history";

let layerSeq = 0;
function makeLayer(name: string): EditLayer {
  return { id: `layer-${++layerSeq}-${Math.random().toString(36).slice(2, 7)}`, name, visible: true, mode: "add", invert: false, data: null };
}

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
  onGenerativeFill,
}: {
  imageUrl: string;
  projectId: string;
  parentVersionId?: string;
  initialRecipe?: unknown;
  onClose: () => void;
  onSaved?: () => void;
  /** Surgical delta loop: regenerate only the painted region via the masked-fill model. */
  onGenerativeFill?: (opts: {
    maskDataUrl: string;
    maskSize: { width: number; height: number };
    prompt: string;
  }) => Promise<void> | void;
}) {
  const [tab, setTab] = useState<Tab>("adjust");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [compareUrl, setCompareUrl] = useState<string | null>(null);
  const [thumb, setThumb] = useState<ImageData | null>(null);
  const [coverage, setCoverage] = useState(0);
  const [loaded, setLoaded] = useState<{ img: HTMLImageElement; w: number; h: number } | null>(null);
  // Surgical delta loop: prompt for the masked region + in-flight flag.
  const [fillPrompt, setFillPrompt] = useState("");
  const [filling, setFilling] = useState(false);

  // Mask is a stack of selection layers; their composite drives the renderer.
  const [layers, setLayers] = useState<EditLayer[]>([makeLayer("Layer 1")]);
  const [activeLayerId, setActiveLayerId] = useState<string>(layers[0].id);

  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<EditorRenderer | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dimsRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const rafRef = useRef<number>(0);
  // Mirrors for use inside stable callbacks (avoid stale closures / extra deps).
  const layersRef = useRef(layers);
  useEffect(() => { layersRef.current = layers; }, [layers]);
  const activeLayerIdRef = useRef(activeLayerId);
  useEffect(() => { activeLayerIdRef.current = activeLayerId; }, [activeLayerId]);
  const maskRestored = useRef(false);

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

  // Flatten visible layers → renderer + recipe mask metadata. `historyLabel`
  // records a step only when the selection toggles on/off (not on every stroke).
  const applyComposite = useCallback((nextLayers: EditLayer[], historyLabel?: string) => {
    const { w, h } = dimsRef.current;
    if (!w || !h) return;
    const composite = compositeLayers(nextLayers, w, h);
    const data = composite.getContext("2d")!.getImageData(0, 0, w, h);
    const empty = isMaskEmpty(data);
    maskCanvasRef.current = empty ? null : composite;
    setCoverage(empty ? 0 : maskCoverage(data));
    const feather = recipe.present.mask?.feather ?? 0;
    applyMaskTexture(empty ? null : composite, feather);
    const wasActive = !!recipe.present.mask;
    const nextRecipe: EditRecipe = {
      ...recipe.present,
      mask: empty ? null : { dataUrl: "", width: w, height: h, invert: recipe.present.mask?.invert ?? false, feather },
    };
    if (historyLabel && wasActive !== !empty) recipe.push(nextRecipe, empty ? "Mask cleared" : historyLabel, "mask");
    else recipe.replace(nextRecipe);
    if (!compareUrl) scheduleRender(nextRecipe);
  }, [recipe, applyMaskTexture, compareUrl, scheduleRender]);

  // Mask painter emits the active layer's canvas; store it + recomposite.
  const onMaskUpdate = useCallback((canvas: HTMLCanvasElement | null) => {
    const { w, h } = dimsRef.current;
    const data = canvas ? canvas.getContext("2d")!.getImageData(0, 0, w, h) : null;
    const id = activeLayerIdRef.current;
    const next = layersRef.current.map((l) => (l.id === id ? { ...l, data } : l));
    setLayers(next);
    applyComposite(next, "Mask applied");
  }, [applyComposite]);

  // Restore a previously-saved mask into the first layer once the image is ready.
  useEffect(() => {
    if (!ready || maskRestored.current) return;
    maskRestored.current = true;
    const saved = recipe.present.mask;
    if (!saved?.dataUrl) return;
    const { w, h } = dimsRef.current;
    let cancelled = false;
    dataUrlToImageData(saved.dataUrl, w, h)
      .then((data) => {
        if (cancelled) return;
        const next = layersRef.current.map((l, i) => (i === 0 ? { ...l, data } : l));
        setLayers(next);
        applyComposite(next);
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // ── Mask layer operations ──────────────────────────────────────────────────
  const addLayer = () => {
    const l = makeLayer(`Layer ${layers.length + 1}`);
    setLayers([...layers, l]);
    setActiveLayerId(l.id);
  };
  const removeLayer = (id: string) => {
    let next = layers.filter((l) => l.id !== id);
    if (next.length === 0) next = [makeLayer("Layer 1")];
    setLayers(next);
    if (id === activeLayerId) setActiveLayerId(next[0].id);
    applyComposite(next);
  };
  const patchLayer = (id: string, patch: Partial<EditLayer>, recompose: boolean) => {
    const next = layers.map((l) => (l.id === id ? { ...l, ...patch } : l));
    setLayers(next);
    if (recompose) applyComposite(next);
  };
  const moveLayer = (id: string, dir: -1 | 1) => {
    const i = layers.findIndex((l) => l.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= layers.length) return;
    const next = [...layers];
    [next[i], next[j]] = [next[j], next[i]];
    setLayers(next);
    applyComposite(next);
  };

  // The other visible layers, pre-tinted, shown as faint context while painting
  // the active one — so toggling any layer's visibility is visible on the canvas.
  const activeLayer = layers.find((l) => l.id === activeLayerId);
  const underlay = useMemo(() => {
    if (!loaded) return null;
    const others = layers.filter((l) => l.id !== activeLayerId && l.visible && l.data);
    if (others.length === 0) return null;
    return tintMask(compositeLayers(others, loaded.w, loaded.h), 16, 185, 185, 0.5);
  }, [layers, activeLayerId, loaded]);

  const setRecipe = (patch: Partial<EditRecipe>, commit: boolean, label = "Edit", kind: HistoryKind = "edit") => {
    const next = { ...recipe.present, ...patch };
    if (commit) recipe.push(next, label, kind); // discrete change (preset) → one entry
    else recipe.preview(next);                   // live drag → previews, committed on release
  };

  // Live feather drag: preview without spamming history; commit on release.
  const previewMaskFeather = (feather: number) => {
    if (!recipe.present.mask) return;
    const mask = { ...recipe.present.mask, feather };
    recipe.preview({ ...recipe.present, mask });
    applyMaskTexture(maskCanvasRef.current, feather);
    if (!compareUrl) scheduleRender({ ...recipe.present, mask });
  };

  // Update mask metadata (invert/feather) + re-sync the renderer texture/preview.
  const setMaskField = (patch: { invert?: boolean; feather?: number }, label: string) => {
    if (!recipe.present.mask) return;
    const mask = { ...recipe.present.mask, ...patch };
    recipe.push({ ...recipe.present, mask }, label, "mask");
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

  async function handleGenerativeFill() {
    if (!maskCanvasRef.current || !onGenerativeFill || !fillPrompt.trim() || coverage <= 0) return;
    setFilling(true);
    setError(null);
    try {
      // Bake the mask at the source's natural resolution so it matches the image the fill
      // model receives (mask and image dimensions must line up).
      const feather = recipe.present.mask?.feather ?? 0;
      const maskDataUrl = maskToDataUrl(maskCanvasRef.current, feather, 0);
      const { w, h } = dimsRef.current;
      await onGenerativeFill({ maskDataUrl, maskSize: { width: w, height: h }, prompt: fillPrompt.trim() });
      // The page closes the modal and runs the loop; nothing more to do here.
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setFilling(false);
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
    { key: "history", label: "History", icon: HistoryIcon },
  ];

  const resetAll = () => {
    recipe.reset(defaultRecipe(), "Reset all", "reset");
    const fresh = makeLayer("Layer 1");
    setLayers([fresh]);
    setActiveLayerId(fresh.id);
    maskCanvasRef.current = null;
    setCoverage(0);
    applyMaskTexture(null, 0);
  };

  const body = (
    <div className="editor-modal fixed inset-0 z-50 flex flex-col bg-neutral-950 text-neutral-100">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Sliders className="h-4 w-4 text-cerion-accent" />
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
              compareUrl ? "border-cerion-accent bg-cerion-accent/20 text-cerion-accent" : "border-neutral-700 text-neutral-300 hover:bg-neutral-800"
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
            className="flex items-center gap-1.5 rounded-md bg-cerion-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-cerion-accent disabled:opacity-40"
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
          {/* Mask painter (only on mask tab) — keyed per layer so switching the
              active layer reloads its painted pixels into the canvas. */}
          {ready && !compareUrl && tab === "mask" && loaded && (
            <div className="h-full w-full max-w-3xl">
              <MaskCanvas
                key={activeLayerId}
                image={loaded.img}
                width={loaded.w}
                height={loaded.h}
                initial={activeLayer?.data ?? null}
                underlay={underlay}
                activeVisible={activeLayer?.visible ?? true}
                onMaskUpdate={onMaskUpdate}
              />
            </div>
          )}
          {/* Surgical delta loop: describe a change for just the painted region. paste_back
              keeps the rest of the render pixel-identical. */}
          {ready && !compareUrl && tab === "mask" && onGenerativeFill && coverage > 0 && (
            <div className="absolute bottom-4 left-1/2 flex w-[min(36rem,90%)] -translate-x-1/2 items-center gap-2 rounded-lg border border-neutral-700 bg-neutral-900/95 p-2 shadow-xl backdrop-blur">
              <input
                type="text"
                value={fillPrompt}
                onChange={(e) => setFillPrompt(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void handleGenerativeFill(); }}
                placeholder="Describe the change for this region — e.g. Carrara marble countertop"
                disabled={filling}
                className="min-w-0 flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-500 focus:border-cerion-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleGenerativeFill()}
                disabled={filling || !fillPrompt.trim()}
                className="flex shrink-0 items-center gap-1.5 rounded-md bg-cerion-accent px-3 py-1.5 text-xs font-medium text-white disabled:opacity-40"
              >
                {filling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />}
                Generative fill
              </button>
            </div>
          )}
          {/* WebGL preview (hidden, not unmounted, on mask/compare to keep GL alive).
              Stays visible on the History tab so jumping steps shows the photo at
              that point. */}
          <canvas
            ref={glCanvasRef}
            className={`max-h-full max-w-full object-contain shadow-2xl ${tab === "mask" || compareUrl ? "hidden" : ""}`}
            style={{ imageRendering: "auto" }}
          />

          {/* Tie the preview to the selected history step. */}
          {ready && !compareUrl && tab === "history" && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center">
              <span className="rounded-full bg-black/60 px-3 py-1 text-[11px] text-white/90 backdrop-blur-sm">
                Showing: <span className="font-medium">{recipe.timeline[recipe.position]?.label ?? "Original"}</span>
                {recipe.position === 0 ? " (original)" : ` · step ${recipe.position}/${recipe.timeline.length - 1}`}
              </span>
            </div>
          )}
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
                    tab === t.key ? "bg-neutral-900 text-cerion-accent" : "text-neutral-500 hover:text-neutral-300"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {tab !== "mask" && tab !== "history" && (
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
                        onClick={() => setRecipe({ adjustments: { ...recipe.present.adjustments, ...p.adjustments } }, true, `Preset · ${p.name}`, "preset")}
                        className="rounded-md border border-neutral-700 px-2 py-1.5 text-[11px] text-neutral-300 hover:border-cerion-accent hover:text-white"
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
                <AdjustmentsPanel
                  value={recipe.present.adjustments}
                  onChange={(adjustments) => setRecipe({ adjustments }, false)}
                  onCommit={(label) => recipe.commit(label ?? "Basic adjustment", "basic")}
                />
              </>
            )}
            {tab === "curves" && (
              <CurvesEditor
                value={recipe.present.curves}
                onChange={(curves) => setRecipe({ curves }, false)}
                onCommit={() => recipe.commit("Curve adjustment", "curve")}
              />
            )}
            {tab === "hsl" && (
              <HslPanel
                value={recipe.present.hsl}
                onChange={(hsl) => setRecipe({ hsl }, false)}
                onCommit={() => recipe.commit("Color (HSL)", "hsl")}
              />
            )}
            {tab === "history" && (
              <HistoryPanel
                timeline={recipe.timeline}
                position={recipe.position}
                onJump={recipe.jumpTo}
                onUndo={recipe.undo}
                onRedo={recipe.redo}
                canUndo={recipe.canUndo}
                canRedo={recipe.canRedo}
              />
            )}
            {tab === "mask" && (
              <div className="space-y-4 text-xs">
                {/* Mask layer stack */}
                <LayersPanel
                  layers={layers}
                  activeId={activeLayerId}
                  onSelect={setActiveLayerId}
                  onAdd={addLayer}
                  onRemove={removeLayer}
                  onToggleVisible={(id) => patchLayer(id, { visible: !layers.find((l) => l.id === id)?.visible }, true)}
                  onSetMode={(id, mode) => patchLayer(id, { mode }, true)}
                  onToggleInvert={(id) => patchLayer(id, { invert: !layers.find((l) => l.id === id)?.invert }, true)}
                  onRename={(id, name) => patchLayer(id, { name }, false)}
                  onMove={moveLayer}
                />

                <div className="h-px bg-neutral-800" />

                {/* Coverage readout */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-neutral-400">
                    <span>Selection coverage</span>
                    <span className="tabular-nums text-neutral-200">{Math.round(coverage * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-neutral-800">
                    <div className="h-full rounded-full bg-cerion-accent transition-all" style={{ width: `${Math.round(coverage * 100)}%` }} />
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
                        onClick={() => setMaskField({ invert: inv }, `Edits to ${label} selection`)}
                        className={`flex-1 rounded-md py-1.5 text-[11px] capitalize transition-colors disabled:opacity-40 ${
                          (recipe.present.mask?.invert ?? false) === inv && recipe.present.mask
                            ? "bg-cerion-accent text-white"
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
                  onChange={previewMaskFeather}
                  onCommit={() => recipe.commit(`Feather ${recipe.present.mask?.feather ?? 0}px`, "mask")}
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
            <button onClick={resetAll} className="hover:text-neutral-300">Reset all</button>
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
