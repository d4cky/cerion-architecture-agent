"use client";

import { useEffect, useRef, useState } from "react";
import { RenderImage } from "@/components/landing/studio/RenderImage";
import { V2 } from "@/lib/landing/session";
import { alongLoop } from "@/lib/landing/lab";
import { useInView } from "@/components/landing/useInView";
import { prefersReducedMotion } from "@/components/landing/useSectionProgress";

/**
 * A review in progress: teammates' cursors in the room, comments pinned to the image as they're
 * made. Tap the image to leave your own. Simulated — nothing is sent anywhere.
 */
const PEOPLE = [
  { name: "Anna", tone: "#38bdf8", path: [[0.22, 0.38], [0.4, 0.5], [0.34, 0.66], [0.18, 0.55]] as const, speed: 0.045 },
  { name: "Minh", tone: "#a78bfa", path: [[0.7, 0.3], [0.82, 0.45], [0.66, 0.6], [0.58, 0.4]] as const, speed: 0.035 },
];

const SCRIPT = [
  { who: "Anna", tone: "#38bdf8", x: 0.3, y: 0.46, text: "Warmer oak on the soffit?" },
  { who: "Minh", tone: "#a78bfa", x: 0.72, y: 0.38, text: "Keep this glazing exactly." },
  { who: "Anna", tone: "#38bdf8", x: 0.5, y: 0.72, text: "Planting reads great at dusk." },
];

interface Pin {
  who: string;
  tone: string;
  x: number;
  y: number;
  text: string;
}

export function LiveReview() {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useInView(ref, 0.3);
  const cursors = useRef<(HTMLDivElement | null)[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [mine, setMine] = useState<Pin[]>([]);

  // Cursors glide only while the card is on screen, and not at all for reduced motion. They're moved
  // by writing styles directly, so the animation never re-renders the component.
  useEffect(() => {
    const place = (t: number) =>
      PEOPLE.forEach((p, i) => {
        const [x, y] = alongLoop(p.path, t * p.speed);
        const el = cursors.current[i];
        if (el) {
          el.style.left = `${x * 100}%`;
          el.style.top = `${y * 100}%`;
        }
      });
    place(0);
    if (!shown || prefersReducedMotion()) return;
    const el = ref.current;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    if (el) io.observe(el);
    let raf = 0;
    let t = 0;
    let last = performance.now();
    const loop = (now: number) => {
      if (visible) {
        t += (now - last) / 1000;
        place(t);
      }
      last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [shown]);

  // Comments arrive one by one once the card is seen.
  useEffect(() => {
    if (!shown) return;
    if (prefersReducedMotion()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reduced motion: show the whole thread
      setPins(SCRIPT);
      return;
    }
    const timers = SCRIPT.map((c, i) => window.setTimeout(() => setPins((p) => [...p, c]), 900 + i * 1600));
    return () => timers.forEach(clearTimeout);
  }, [shown]);

  const drop = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    setMine((m) => [...m.slice(-2), { who: "You", tone: "#ff5722", x, y, text: "Your note" }]);
  };

  const all = [...pins, ...mine];
  return (
    <div ref={ref} className="flex h-full flex-col">
      <div className="relative min-h-[200px] flex-1 cursor-copy overflow-hidden" onClick={drop} role="img" aria-label="A render under review, with teammates' comments pinned to it">
        <RenderImage id={V2.id} alt="" thumb lazy className="absolute inset-0" />
        <div className="absolute inset-0 bg-black/15" />
        {all.map((p, i) => (
          <div key={`${p.who}-${i}`} className="absolute -translate-x-1/2 -translate-y-1/2 animate-fade-scale-in" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
            <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-white shadow-lg ring-2 ring-white" style={{ background: p.tone }}>
              {i + 1}
            </span>
          </div>
        ))}
        {PEOPLE.map((p, i) => {
          return (
            <div
              key={p.name}
              ref={(el) => {
                cursors.current[i] = el;
              }}
              className="pointer-events-none absolute"
              aria-hidden
            >
              <svg width="14" height="18" viewBox="0 0 16 20" className="drop-shadow">
                <path d="M1 1 L1 16 L5 12.5 L8 19 L10.5 18 L7.7 11.6 L13 11.6 Z" fill="white" stroke="black" strokeWidth="1" />
              </svg>
              <span className="ml-3 rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-white" style={{ background: p.tone }}>
                {p.name}
              </span>
            </div>
          );
        })}
      </div>
      <ol className="max-h-32 space-y-1.5 overflow-y-auto px-5 py-3 text-xs sm:px-6" aria-live="polite">
        {all.length === 0 && <li className="text-white/45">Waiting for the team…</li>}
        {all.map((p, i) => (
          <li key={`${p.who}-${i}`} className="flex gap-2 text-white/70">
            <span className="font-semibold" style={{ color: p.tone }}>
              {i + 1}. {p.who}
            </span>
            <span className="truncate">{p.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
