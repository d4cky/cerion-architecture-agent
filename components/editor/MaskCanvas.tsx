"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Brush, Pentagon, Undo2, Redo2, Trash2, Eraser,
  Maximize2, Minimize2, FlipHorizontal2, ZoomIn, ZoomOut, Scan,
} from "lucide-react";
import { useHistory } from "@/hooks/useHistory";
import { createMaskCanvas, growShrink, invertMask } from "@/lib/editor/mask";
import { EditorSlider } from "./EditorSlider";

type Tool = "brush" | "erase" | "polygon";

/**
 * Brush + polygon mask painter at native image resolution. Emits the live mask
 * canvas to the parent after every change so the WebGL preview can blend it.
 */
export function MaskCanvas({
  image,
  width,
  height,
  initial,
  underlay,
  activeVisible = true,
  onMaskUpdate,
}: {
  image: HTMLImageElement;
  width: number;
  height: number;
  initial?: ImageData | null;
  /** Pre-tinted composite of the other visible layers, shown as faint context. */
  underlay?: HTMLCanvasElement | null;
  /** When false the active layer is hidden, so its overlay is not drawn. */
  activeVisible?: boolean;
  onMaskUpdate: (canvas: HTMLCanvasElement | null) => void;
}) {
  // The persistent full-resolution mask buffer (offscreen).
  const mask = useMemo(() => createMaskCanvas(width, height), [width, height]);
  // Fetch the 2D context locally inside each handler (never as a render-scoped
  // value) so the compiler doesn't see cross-render mutation of a shared handle.
  const getCtx = useCallback(() => mask.getContext("2d")!, [mask]);

  const dispRef = useRef<HTMLCanvasElement>(null);

  const [tool, setTool] = useState<Tool>("brush");
  const [brushSize, setBrushSize] = useState(60);
  const [opacity, setOpacity] = useState(60);
  const [zoom, setZoom] = useState(1);
  const [poly, setPoly] = useState<{ x: number; y: number }[]>([]);

  const history = useHistory<ImageData>(initial ?? new ImageData(width, height), 25);
  const drawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);
  const dragVertex = useRef<number | null>(null); // index of polygon point being moved

  const readMask = useCallback(
    () => getCtx().getImageData(0, 0, width, height),
    [getCtx, width, height],
  );

  // Render the source + colored mask overlay onto the display canvas.
  const paintDisplay = useCallback((maskData: ImageData) => {
    const disp = dispRef.current;
    if (!disp) return;
    const ctx = disp.getContext("2d")!;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    // Other visible layers as faint context underneath the active overlay.
    if (underlay) ctx.drawImage(underlay, 0, 0);
    // The active layer's editable overlay (skipped when the layer is hidden).
    if (activeVisible) {
      const overlay = createMaskCanvas(width, height);
      const octx = overlay.getContext("2d")!;
      const od = octx.createImageData(width, height);
      for (let i = 0; i < width * height; i++) {
        const a = maskData.data[i * 4 + 3];
        od.data[i * 4] = 56;
        od.data[i * 4 + 1] = 120;
        od.data[i * 4 + 2] = 246;
        od.data[i * 4 + 3] = (a * opacity) / 100;
      }
      octx.putImageData(od, 0, 0);
      ctx.drawImage(overlay, 0, 0);
    }
    if (poly.length > 0) {
      ctx.strokeStyle = "#3e63dd";
      ctx.fillStyle = "#3e63dd44";
      ctx.lineWidth = 2 / zoom;
      ctx.beginPath();
      poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      const canClose = poly.length >= 3;
      poly.forEach((p, i) => {
        const r = (i === 0 ? 6 : 5) / zoom;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        // First vertex turns solid blue once the shape can close, to signal "click to finish".
        ctx.fillStyle = i === 0 && canClose ? "#3e63dd" : "#fff";
        ctx.fill();
        ctx.lineWidth = 1.5 / zoom;
        ctx.strokeStyle = "#3e63dd";
        ctx.stroke();
      });
    }
  }, [image, width, height, opacity, poly, zoom, underlay, activeVisible]);

  // Restore history snapshot into the mask buffer whenever present changes.
  useEffect(() => {
    getCtx().putImageData(history.present, 0, 0);
    onMaskUpdate(mask);
    paintDisplay(history.present);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history.present]);

  // Repaint overlay when display-only options change.
  useEffect(() => {
    paintDisplay(readMask());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opacity, poly, zoom, underlay, activeVisible]);

  const eventToImage = (e: React.PointerEvent): { x: number; y: number } => {
    const rect = dispRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * width,
      y: ((e.clientY - rect.top) / rect.height) * height,
    };
  };

  const stamp = (from: { x: number; y: number } | null, to: { x: number; y: number }) => {
    const ctx = getCtx();
    ctx.globalCompositeOperation = tool === "erase" ? "destination-out" : "source-over";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = brushSize;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(from ? from.x : to.x, from ? from.y : to.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.globalCompositeOperation = "source-over";
  };

  const commit = () => {
    history.push(readMask());
    onMaskUpdate(mask);
  };

  // Index of an existing polygon vertex within grab range of `p` (or -1).
  const vertexAt = (p: { x: number; y: number }) => {
    const hit = 10 / zoom; // image-space radius, constant on screen across zoom
    for (let i = 0; i < poly.length; i++) {
      if (Math.hypot(poly[i].x - p.x, poly[i].y - p.y) <= hit) return i;
    }
    return -1;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = eventToImage(e);
    if (tool === "polygon") {
      const hit = vertexAt(p);
      // Clicking the first vertex (with a valid shape) closes + fills the polygon.
      if (hit === 0 && poly.length >= 3) { closePolygon(); return; }
      // Clicking any existing vertex grabs it for repositioning.
      if (hit >= 0) { dragVertex.current = hit; return; }
      setPoly((prev) => [...prev, p]);
      return;
    }
    drawing.current = true;
    lastPt.current = p;
    stamp(null, p);
    paintDisplay(readMask());
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (tool === "polygon") {
      if (dragVertex.current === null) return;
      const p = eventToImage(e);
      setPoly((prev) => prev.map((v, i) => (i === dragVertex.current ? p : v)));
      return;
    }
    if (!drawing.current) return;
    const p = eventToImage(e);
    stamp(lastPt.current, p);
    lastPt.current = p;
    paintDisplay(readMask());
  };

  const onPointerUp = () => {
    if (tool === "polygon") { dragVertex.current = null; return; }
    if (!drawing.current) return;
    drawing.current = false;
    lastPt.current = null;
    commit();
  };

  const closePolygon = () => {
    if (poly.length < 3) { setPoly([]); return; }
    const ctx = getCtx();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    poly.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.fill();
    setPoly([]);
    commit();
  };

  const applyGrowShrink = (radius: number) => {
    getCtx().putImageData(growShrink(readMask(), radius), 0, 0);
    commit();
  };

  const applyInvert = () => {
    getCtx().putImageData(invertMask(readMask()), 0, 0);
    commit();
  };

  const clearAll = () => {
    getCtx().clearRect(0, 0, width, height);
    commit();
  };

  const clampZoom = (z: number) => Math.min(8, Math.max(0.25, z));

  const btn = "flex h-8 w-8 items-center justify-center rounded-md transition-colors";
  const active = "bg-cerion-accent text-white";
  const idle = "bg-neutral-800 text-neutral-300 hover:bg-neutral-700";

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" title="Brush" className={`${btn} ${tool === "brush" ? active : idle}`} onClick={() => { setTool("brush"); setPoly([]); }}><Brush className="h-4 w-4" /></button>
        <button type="button" title="Erase" className={`${btn} ${tool === "erase" ? active : idle}`} onClick={() => { setTool("erase"); setPoly([]); }}><Eraser className="h-4 w-4" /></button>
        <button type="button" title="Polygon" className={`${btn} ${tool === "polygon" ? active : idle}`} onClick={() => setTool("polygon")}><Pentagon className="h-4 w-4" /></button>
        {tool === "polygon" && (
          <button type="button" onClick={closePolygon} className="rounded-md bg-cerion-accent px-2 py-1 text-xs text-white hover:bg-cerion-accent">Fill ({poly.length})</button>
        )}
        <div className="mx-1 h-5 w-px bg-neutral-700" />
        <button type="button" title="Undo" disabled={!history.canUndo} className={`${btn} ${idle} disabled:opacity-30`} onClick={history.undo}><Undo2 className="h-4 w-4" /></button>
        <button type="button" title="Redo" disabled={!history.canRedo} className={`${btn} ${idle} disabled:opacity-30`} onClick={history.redo}><Redo2 className="h-4 w-4" /></button>
        <div className="mx-1 h-5 w-px bg-neutral-700" />
        <button type="button" title="Grow selection" className={`${btn} ${idle}`} onClick={() => applyGrowShrink(4)}><Maximize2 className="h-4 w-4" /></button>
        <button type="button" title="Shrink selection" className={`${btn} ${idle}`} onClick={() => applyGrowShrink(-4)}><Minimize2 className="h-4 w-4" /></button>
        <button type="button" title="Invert selection" className={`${btn} ${idle}`} onClick={applyInvert}><FlipHorizontal2 className="h-4 w-4" /></button>
        <button type="button" title="Clear" className={`${btn} ${idle}`} onClick={clearAll}><Trash2 className="h-4 w-4" /></button>

        {/* Pixel-level zoom controls */}
        <div className="ml-auto flex items-center gap-1">
          <button type="button" title="Zoom out" className={`${btn} ${idle}`} onClick={() => setZoom((z) => clampZoom(z * 0.8))}><ZoomOut className="h-4 w-4" /></button>
          <button type="button" title="Actual pixels (1:1)" className={`${btn} ${zoom === 1 ? active : idle}`} onClick={() => setZoom(1)}><Scan className="h-4 w-4" /></button>
          <button type="button" title="Zoom in" className={`${btn} ${idle}`} onClick={() => setZoom((z) => clampZoom(z * 1.25))}><ZoomIn className="h-4 w-4" /></button>
          <span className="w-10 text-right text-[11px] tabular-nums text-neutral-500">{Math.round(zoom * 100)}%</span>
        </div>
      </div>

      <div className="relative flex-1 overflow-auto rounded-lg border border-neutral-800 bg-neutral-950">
        <canvas
          ref={dispRef}
          width={width}
          height={height}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onWheel={(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            setZoom((z) => clampZoom(z - e.deltaY * 0.002));
          }}
          className="block max-w-none origin-top-left touch-none"
          style={{ width: width * zoom, height: height * zoom, cursor: tool === "polygon" ? "crosshair" : "crosshair" }}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 px-1">
        <EditorSlider label="Brush size" value={brushSize} min={2} max={400} defaultValue={60} onChange={setBrushSize} />
        <EditorSlider label="Overlay opacity" value={opacity} min={10} max={100} defaultValue={60} onChange={setOpacity} />
      </div>
      <p className="px-1 text-[10px] text-neutral-600">
        {tool === "polygon"
          ? "Click to drop points · drag a point to adjust it · click the first point (or Fill) to close the selection"
          : "Ctrl/⌘ + scroll or the zoom buttons for pixel-level detail · Invert swaps the painted region for its complement"}
      </p>
    </div>
  );
}
