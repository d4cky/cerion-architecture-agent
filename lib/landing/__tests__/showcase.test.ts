import { describe, it, expect } from "vitest";
import { CHAPTERS, chapterAt, showcaseAt, track, FOCUS, REVIEW, VIEWPORT, WINDOW, fitFocus, focusFor } from "@/lib/landing/showcase";
import { DUSK_CANDIDATES, SESSION, V1, V2, V4 } from "@/lib/landing/session";

const sample = (n = 400) => Array.from({ length: n + 1 }, (_, i) => i / n);

describe("chapters", () => {
  it("cover [0, 1] contiguously", () => {
    expect(CHAPTERS[0].start).toBe(0);
    expect(CHAPTERS.at(-1)!.end).toBe(1);
    for (let i = 1; i < CHAPTERS.length; i++) expect(CHAPTERS[i].start).toBe(CHAPTERS[i - 1].end);
  });

  it("maps progress to exactly one chapter, including the ends", () => {
    expect(chapterAt(0).chapter.id).toBe("brief");
    expect(chapterAt(0.25).chapter.id).toBe("generate");
    expect(chapterAt(1).chapter.id).toBe("review");
    expect(chapterAt(-5).chapter.id).toBe("brief");
  });
});

describe("track", () => {
  it("holds before the first key and after the last, and hits every key", () => {
    const keys = [[0.2, 10], [0.5, 20], [0.8, -4]] as const;
    expect(track(keys, 0)).toBe(10);
    expect(track(keys, 0.5)).toBe(20);
    expect(track(keys, 1)).toBe(-4);
  });
});

describe("the example session", () => {
  it("replays the project from an empty viewport", () => {
    for (const p of [0, 0.1]) {
      const s = showcaseAt(p);
      expect(s.baseId).toBeNull();
      expect(s.nextId).toBeNull();
      expect(s.versions).toBe(0);
    }
  });

  it("types the brief, then generates v1 with its QC score", () => {
    expect(showcaseAt(0.14).typed).toBe(V1.typed);
    const running = showcaseAt(0.2);
    expect(running.running).toBe(true);
    expect(running.runningModel).toBe("Nano Banana Pro");
    const done = showcaseAt(0.3);
    expect(done.baseId).toBe(V1.id);
    expect(done.qc).toBe(V1.qc);
    expect(done.previewTitle).toBe(V1.title);
  });

  it("revises into v2 and adds it to the timeline", () => {
    const s = showcaseAt(0.49);
    expect(s.baseId).toBe(V2.id);
    expect(s.versions).toBe(2);
    expect(s.qc).toBe(V2.qc);
  });

  it("promotes the compare run's winner", () => {
    const s = showcaseAt(0.67);
    expect(s.baseId).toBe(V4.id);
    expect(DUSK_CANDIDATES[0].winner).toBe(true);
    expect(s.qc).toBe(V4.qc);
  });

  it("books credits when each model call is accepted, and never un-books them", () => {
    let last = 0;
    for (const p of sample()) {
      const { creditsUsed } = showcaseAt(p);
      expect(creditsUsed).toBeGreaterThanOrEqual(last);
      last = creditsUsed;
    }
    const total = V1.credits + V2.credits + DUSK_CANDIDATES.reduce((s, c) => s + c.credits, 0);
    expect(showcaseAt(1).creditsUsed).toBe(total);
    expect(showcaseAt(1).creditsUsed).toBeLessThan(showcaseAt(1).creditsLimit);
  });

  it("uses only renders from the recorded session", () => {
    const ids = new Set<string>(SESSION.renders.map((r) => r.id));
    for (const p of sample()) {
      const s = showcaseAt(p);
      if (s.baseId) expect(ids.has(s.baseId)).toBe(true);
      if (s.nextId) expect(ids.has(s.nextId)).toBe(true);
    }
  });

  it("keeps every value in range across the whole scroll", () => {
    for (const p of sample()) {
      const s = showcaseAt(p);
      for (const v of [s.reveal, s.candidates, s.promote]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      if (s.compare !== null) expect(s.compare).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(s.cursor.x + s.cursor.y)).toBe(true);
    }
  });

  it("shows a version the viewport can actually display at every point after v1", () => {
    for (const p of sample()) {
      const s = showcaseAt(p);
      if (p >= 0.28) expect(s.baseId ?? s.nextId).not.toBeNull();
    }
  });

  it("switches to the history tab for the versions chapter and slides the compare", () => {
    const s = showcaseAt(0.8);
    expect(s.tab).toBe("history");
    expect(s.compare).not.toBeNull();
    expect(showcaseAt(0.9).compare).toBeNull();
  });

  it("shares the render, then the client pins two comments and approves it", () => {
    expect(showcaseAt(0.84)).toMatchObject({ shareOpen: false, shared: false, pins: 0, approved: false });
    expect(showcaseAt(0.88)).toMatchObject({ shareOpen: true, shared: true, pins: 0 });
    expect(showcaseAt(0.92)).toMatchObject({ shareOpen: false, pins: 1, approved: false });
    expect(showcaseAt(0.95).pins).toBe(2);
    expect(showcaseAt(0.98).approved).toBe(true);
    // Once placed, a comment never disappears.
    let last = 0;
    for (const p of sample()) {
      const { pins } = showcaseAt(p);
      expect(pins).toBeGreaterThanOrEqual(last);
      last = pins;
    }
  });

  it("the client's cursor stays on the render and reaches each pin as it's placed", () => {
    for (const p of sample()) {
      const { client } = showcaseAt(p);
      if (!client.visible || p < 0.912) continue;
      expect(client.x).toBeGreaterThanOrEqual(VIEWPORT.x);
      expect(client.x).toBeLessThanOrEqual(VIEWPORT.x + VIEWPORT.w);
      expect(client.y).toBeGreaterThanOrEqual(VIEWPORT.y);
      expect(client.y).toBeLessThanOrEqual(VIEWPORT.y + VIEWPORT.h);
    }
    expect(showcaseAt(0.914).client).toMatchObject({ x: REVIEW.pins[0].x, y: REVIEW.pins[0].y, down: true });
    expect(showcaseAt(0.944).client).toMatchObject({ x: REVIEW.pins[1].x, y: REVIEW.pins[1].y, down: true });
    expect(showcaseAt(0.5).client.visible).toBe(false);
  });
});

describe("phones follow the action", () => {
  it("shows the render while it resolves, and the panel while the cursor works there", () => {
    expect(focusFor(showcaseAt(0.2))).toEqual(FOCUS.viewport); // generating v1
    const typing = showcaseAt(0.36);
    if (typing.cursor.visible && typing.cursor.x >= FOCUS.aside.x - 24 && !typing.running) expect(focusFor(typing)).toEqual(FOCUS.aside);
    expect(focusFor(showcaseAt(0.6))).toEqual(FOCUS.viewport); // compare run
  });

  it("shows the share popover, then the render the client is commenting on", () => {
    expect(focusFor(showcaseAt(0.88))).toEqual(FOCUS.share);
    expect(focusFor(showcaseAt(0.93))).toEqual(FOCUS.viewport);
    expect(focusFor(showcaseAt(0.98))).toEqual(FOCUS.viewport);
  });

  it("fits the region and never shows past the window's edges", () => {
    for (const f of Object.values(FOCUS)) {
      for (const [w, h] of [[296, 296], [366, 366], [500, 300]]) {
        const t = fitFocus(f, w, h);
        expect(t.scale).toBeGreaterThan(0.35);
        // Each axis: the window covers the frame, or sits centred in it.
        for (const [pos, size, frame] of [[t.x, WINDOW.width * t.scale, w], [t.y, WINDOW.height * t.scale, h]]) {
          if (size >= frame) {
            expect(pos).toBeLessThanOrEqual(0);
            expect(pos + size).toBeGreaterThanOrEqual(frame - 0.5);
          } else {
            expect(pos).toBeCloseTo((frame - size) / 2);
          }
        }
      }
    }
  });
});
