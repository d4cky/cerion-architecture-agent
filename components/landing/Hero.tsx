"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown } from "lucide-react";
import {
  HERO_STAGES,
  SWEEP_END,
  SWEEP_START,
  heroLookAt,
  heroStageAt,
  heroStillPath,
  stillTransform,
  sweepAt,
  type HeroStageId,
} from "@/lib/landing/hero/story";
import type { HeroScene } from "@/lib/landing/hero/heroScene";
import { prefersReducedMotion, useSectionProgress } from "./useSectionProgress";
import { useSignedInHint } from "./SiteNav";

/**
 * The opening: one building, centred, going from a pencil sketch to a finished dusk render as you
 * scroll — which is what Cerion does. Scroll drives it; nothing plays on its own except the
 * sketch drawing itself in after the loader.
 *
 *   live    capable desktops: the Three.js scene (lib/landing/hero/*), loaded after first paint
 *   stills  phones, tablets, no WebGL: the same four stages pre-rendered, cross-faded by scroll
 *   static  reduced motion: the finished render, no scrubbing
 *
 * The first paint in every mode is the sketch still, which is also exactly the live scene's first
 * frame, so the canvas can fade in over it without a jump.
 */
type Mode = "pending" | "live" | "stills" | "static";

function canRunLive(): boolean {
  // ?hero=live / ?hero=stills force a mode (testing, and a way out if a device misbehaves).
  const forced = new URLSearchParams(window.location.search).get("hero");
  if (forced === "stills") return false;
  if (forced !== "live") {
    if (window.innerWidth < 1024 || window.matchMedia("(pointer: coarse)").matches) return false;
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    if ((nav.deviceMemory ?? 8) < 4 || (nav.hardwareConcurrency ?? 8) < 4 || nav.connection?.saveData) return false;
  }
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    // A software rasteriser (no GPU, or a blocklisted one) would crawl: show the stills instead.
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return forced === "live" || !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

/** Set by LandingLoader when it starts dissolving (see there). */
function loaderDone(): boolean {
  return document.documentElement.dataset.cerionLoaded === "1";
}

export function Hero({ signupLabel }: { signupLabel: string }) {
  const sectionRef = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<Mode>("pending");
  const progress = useSectionProgress(sectionRef);
  const signedIn = useSignedInHint();

  useEffect(() => {
    // Capability checks need the browser; the server renders the sketch still ("pending").
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time client capability detection
    setMode(prefersReducedMotion() ? "static" : canRunLive() ? "live" : "stills");
  }, []);

  const scrubbed = mode !== "static";
  const p = scrubbed ? progress : 1;
  const stage = heroStageAt(p);
  // The headline gives way to the building within the first stretch of scroll.
  const intro = scrubbed ? 1 - Math.min(1, Math.max(0, (progress - 0.02) / 0.1)) : 1;
  const outro = scrubbed ? Math.min(1, Math.max(0, (progress - 0.88) / 0.08)) : 0;

  return (
    <section
      ref={sectionRef}
      id="top"
      aria-label="From sketch to render"
      className="relative"
      style={{ height: scrubbed ? "300vh" : "100svh" }}
    >
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        {/* Stills are rendered centred; the camera's lens shift and dolly are applied here. The static
            (reduced-motion) render stays full-frame with the headline over a darkened sky instead. */}
        <div className="absolute inset-0 will-change-transform" style={mode === "static" ? undefined : stillStyle(mode === "stills" ? progress : 0)}>
          <HeroStill id={mode === "static" ? "render" : "sketch"} priority first />
          {mode === "stills" && <StillsStage p={progress} />}
        </div>
        {mode === "stills" && <ScanLine x={sweepAt(progress)} />}
        {mode === "live" && <LiveStage p={progress} onFail={() => setMode("stills")} />}

        {mode === "static" && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[62%] bg-gradient-to-b from-cerion-stage via-cerion-stage/75 to-transparent" />
        )}
        {/* Soft edges: the nav reads over the top, the next section continues from the bottom. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-cerion-stage/80 to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-cerion-stage to-transparent" />

        {/* Headline: centred over the drawing, then out of the way. */}
        <div
          className="absolute inset-x-0 top-[15svh] flex flex-col items-center px-5 text-center sm:top-[17svh] short:top-[4.75rem]"
          style={{ opacity: intro, transform: `translateY(${(1 - intro) * -28}px)`, visibility: intro < 0.01 ? "hidden" : "visible" }}
        >
          <p className="font-display text-xs uppercase tracking-[0.28em] text-cerion-accent">AI rendering for architects</p>
          <h1 className="mt-4 max-w-4xl text-balance text-[2.5rem] font-semibold leading-[1.02] tracking-[-0.025em] text-cerion-paper sm:text-6xl lg:text-7xl short:mt-2 short:text-4xl">
            From sketch to finished render.
          </h1>
          <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-white/60 sm:text-lg short:hidden">
            Cerion turns a sketch, a massing model or a brief into an architectural render — then lets you revise it in words and keeps every version.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 short:mt-4">
            {signedIn ? (
              <Link href="/dashboard" className="inline-flex h-11 items-center rounded-md bg-cerion-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark">
                Open studio
              </Link>
            ) : (
              <Link href="/signup" className="inline-flex h-11 items-center rounded-md bg-cerion-accent px-6 text-sm font-semibold text-white transition-colors hover:bg-cerion-accent-dark">
                {signupLabel === "Sign up" ? "Get started" : signupLabel}
              </Link>
            )}
            <a href="#product" className="inline-flex h-11 items-center gap-2 rounded-md px-5 text-sm font-medium text-white/75 ring-1 ring-inset ring-white/15 transition-colors hover:text-cerion-paper hover:ring-white/30">
              See it work <ArrowDown className="h-4 w-4" aria-hidden />
            </a>
          </div>
        </div>

        {/* The closing line, as the render settles: a bridge into the product demo below. */}
        {scrubbed && (
          <div
            aria-hidden={outro < 0.5}
            className="pointer-events-none absolute inset-x-0 top-[16svh] px-5 text-center [text-shadow:0_2px_28px_rgba(0,0,0,0.75)] short:top-[13svh]"
            style={{ opacity: outro, transform: `translateY(${(1 - outro) * 16}px)` }}
          >
            <p className="text-balance text-3xl font-semibold tracking-[-0.02em] text-cerion-paper sm:text-5xl">That&apos;s one render.</p>
            <p className="mt-3 text-base text-white/70 sm:text-lg">Now change anything about it — in words.</p>
          </div>
        )}

        <StageRail p={p} active={stage} animated={scrubbed} />
      </div>
    </section>
  );
}

// ── Pictures ─────────────────────────────────────────────────────────────────────────────────────

function stillStyle(p: number): React.CSSProperties {
  const { translateY, scale } = stillTransform(p);
  return { transform: `translateY(${(translateY * 100).toFixed(3)}%) scale(${scale.toFixed(4)})` };
}

function HeroStill({
  id,
  priority = false,
  first = false,
  className = "",
  style,
}: {
  id: HeroStageId;
  priority?: boolean;
  /** The picture the loader waits for (see LandingLoader). */
  first?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const base = heroStillPath(id);
  const portrait = heroStillPath(id, true);
  return (
    <picture className={`absolute inset-0 ${className}`} style={style}>
      <source media="(max-aspect-ratio: 1/1)" srcSet={`${portrait}.avif`} type="image/avif" />
      <source media="(max-aspect-ratio: 1/1)" srcSet={`${portrait}.webp`} type="image/webp" />
      <source srcSet={`${base}.avif`} type="image/avif" />
      <img
        src={`${base}.webp`}
        alt={id === "render" ? "A pavilion by a reflecting pool at dusk, rendered" : ""}
        decoding="async"
        fetchPriority={priority ? "high" : "low"}
        data-hero-first={first || undefined}
        className="h-full w-full object-cover"
      />
    </picture>
  );
}

/** Phones and tablets: the four stages cross-faded by scroll, the render revealed by the sweep. */
function StillsStage({ p }: { p: number }) {
  const look = heroLookAt(p);
  const sweep = sweepAt(p);
  const rendered = p >= SWEEP_END ? 1 : sweep ?? 0;
  return (
    <>
      <HeroStill id="massing" style={{ opacity: look.solid }} />
      <HeroStill id="materials" style={{ opacity: look.materials }} />
      <HeroStill id="render" style={{ clipPath: `inset(0 ${(1 - rendered) * 100}% 0 0)`, visibility: rendered > 0 ? "visible" : "hidden" }} />
    </>
  );
}

/** Desktop: the live scene, faded in over the sketch still once its shaders are compiled. */
function LiveStage({ p, onFail }: { p: number; onFail: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeroScene | null>(null);
  const [ready, setReady] = useState(false);
  const [sweep, setSweep] = useState<number | null>(null);
  const pRef = useRef(p);
  // The scene is created once; a new `onFail` identity on each parent render must not recreate it.
  const failRef = useRef(onFail);

  useEffect(() => {
    failRef.current = onFail;
  }, [onFail]);

  useEffect(() => {
    pRef.current = p;
    sceneRef.current?.setProgress(p);
  }, [p]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    let disposed = false;
    let ro: ResizeObserver | null = null;
    const onLoaded = () => sceneRef.current?.playIntro();

    import("@/lib/landing/hero/heroScene")
      .then(async ({ createHeroScene }) => {
        if (disposed) return;
        const scene = createHeroScene(canvas, { onSweep: setSweep, onContextLost: () => failRef.current() });
        sceneRef.current = scene;
        ro = new ResizeObserver(() => scene.resize(host.clientWidth, host.clientHeight));
        ro.observe(host);
        scene.resize(host.clientWidth, host.clientHeight);
        await scene.warmup();
        if (disposed) return;
        scene.setProgress(pRef.current);
        // If the loader is still up, the sketch draws itself in as it dissolves; if it's already
        // gone, the finished drawing (what the still shows) takes over without a flash.
        if (loaderDone()) scene.playIntro(true);
        else window.addEventListener("cerion:loaded", onLoaded, { once: true });
        setReady(true);
      })
      .catch(() => {
        if (!disposed) failRef.current();
      });

    return () => {
      disposed = true;
      ro?.disconnect();
      window.removeEventListener("cerion:loaded", onLoaded);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden
        className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${ready ? "opacity-100" : "opacity-0"}`}
      />
      <ScanLine x={ready ? sweep : null} />
    </>
  );
}

/** The render pass: an orange line crossing the frame; left of it is finished. */
function ScanLine({ x }: { x: number | null }) {
  if (x === null) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px" style={{ left: `${x * 100}%` }}>
      <div className="absolute inset-y-0 -left-px w-[3px] bg-cerion-accent shadow-[0_0_24px_4px_rgba(255,87,34,0.55)]" />
      <span
        className={`absolute top-[22svh] whitespace-nowrap font-display text-[11px] uppercase tracking-[0.22em] text-cerion-accent ${
          x > 0.8 ? "right-3" : "left-3"
        }`}
      >
        Rendering {Math.round(x * 100)}%
      </span>
    </div>
  );
}

// ── Stage rail ───────────────────────────────────────────────────────────────────────────────────

function StageRail({ p, active, animated }: { p: number; active: number; animated: boolean }) {
  return (
    <ol aria-label="Stages" className="absolute inset-x-0 bottom-7 flex justify-center gap-2 px-4 sm:bottom-9 sm:gap-3 short:bottom-3">
      {HERO_STAGES.map((s, i) => {
        // Within the render stage, the bar follows the sweep rather than the stage's full span.
        const [a, b] = s.id === "render" ? [SWEEP_START, SWEEP_END] : [s.start, s.end];
        const fill = animated ? Math.min(1, Math.max(0, (p - a) / (b - a))) : 1;
        const on = i === active;
        return (
          <li key={s.id} aria-current={on ? "step" : undefined} className="w-[4.6rem] sm:w-28">
            <div className="h-[3px] overflow-hidden rounded-full bg-white/15">
              <div className="h-full origin-left bg-cerion-accent" style={{ transform: `scaleX(${fill})` }} />
            </div>
            <p
              className={`mt-2.5 font-display text-[10px] uppercase tracking-[0.2em] transition-colors duration-300 sm:text-[11px] ${
                on ? "text-cerion-paper" : "text-white/35"
              }`}
            >
              <span className="hidden text-white/35 sm:inline">{String(i + 1).padStart(2, "0")} </span>
              {s.label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
