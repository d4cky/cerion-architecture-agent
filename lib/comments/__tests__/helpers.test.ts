import { describe, it, expect } from "vitest";
import {
  clampUnit,
  relativePoint,
  splitComments,
  canModifyComment,
  authorName,
  timeAgo,
  projectPoint,
  unprojectPoint,
  isWithinBox,
  type ViewTransform,
} from "@/lib/comments/helpers";
import type { RenderComment } from "@/lib/comments/types";

function comment(over: Partial<RenderComment> = {}): RenderComment {
  return {
    id: "c1",
    version_id: "v1",
    project_id: "p1",
    user_id: "u1",
    author_email: "alice@x.com",
    body: "hello",
    x: 0.5,
    y: 0.5,
    resolved: false,
    created_at: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

describe("clampUnit", () => {
  it("passes through values already in range", () => {
    expect(clampUnit(0)).toBe(0);
    expect(clampUnit(0.42)).toBe(0.42);
    expect(clampUnit(1)).toBe(1);
  });
  it("clamps out-of-range values to the unit interval", () => {
    expect(clampUnit(-0.3)).toBe(0);
    expect(clampUnit(2.5)).toBe(1);
  });
  it("treats NaN as 0", () => {
    expect(clampUnit(Number.NaN)).toBe(0);
  });
});

describe("relativePoint", () => {
  const rect = { left: 100, top: 50, width: 200, height: 400 };
  it("maps an absolute point to fractions of the rect", () => {
    expect(relativePoint(200, 250, rect)).toEqual({ x: 0.5, y: 0.5 });
  });
  it("clamps points outside the rect", () => {
    expect(relativePoint(0, 0, rect)).toEqual({ x: 0, y: 0 });
    expect(relativePoint(9999, 9999, rect)).toEqual({ x: 1, y: 1 });
  });
  it("returns the origin for a zero-size rect", () => {
    expect(relativePoint(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe("projectPoint / unprojectPoint", () => {
  const box = { width: 400, height: 300 };
  it("at identity (scale 1, no offset) maps fractions to box pixels", () => {
    const v: ViewTransform = { scale: 1, offset: { x: 0, y: 0 }, ...box };
    expect(projectPoint(0.5, 0.5, v)).toEqual({ x: 200, y: 150 });
    expect(projectPoint(0, 0, v)).toEqual({ x: 0, y: 0 });
    expect(projectPoint(1, 1, v)).toEqual({ x: 400, y: 300 });
  });
  it("zooms about the box centre", () => {
    const v: ViewTransform = { scale: 2, offset: { x: 0, y: 0 }, ...box };
    // centre stays put; corners move outward by the scale factor
    expect(projectPoint(0.5, 0.5, v)).toEqual({ x: 200, y: 150 });
    expect(projectPoint(0, 0, v)).toEqual({ x: -200, y: -150 });
  });
  it("applies pan offset", () => {
    const v: ViewTransform = { scale: 1, offset: { x: 50, y: -30 }, ...box };
    expect(projectPoint(0.5, 0.5, v)).toEqual({ x: 250, y: 120 });
  });
  it("round-trips project → unproject for any transform", () => {
    const v: ViewTransform = { scale: 2.5, offset: { x: 40, y: -60 }, ...box };
    const p = projectPoint(0.3, 0.7, v);
    const back = unprojectPoint(p.x, p.y, v);
    expect(back.x).toBeCloseTo(0.3, 6);
    expect(back.y).toBeCloseTo(0.7, 6);
  });
  it("unproject clamps to the unit range and guards a zero-size box", () => {
    const v: ViewTransform = { scale: 1, offset: { x: 0, y: 0 }, ...box };
    expect(unprojectPoint(-1000, -1000, v)).toEqual({ x: 0, y: 0 });
    expect(unprojectPoint(99999, 99999, v)).toEqual({ x: 1, y: 1 });
    expect(unprojectPoint(10, 10, { scale: 1, offset: { x: 0, y: 0 }, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe("isWithinBox", () => {
  const v: ViewTransform = { scale: 1, offset: { x: 0, y: 0 }, width: 400, height: 300 };
  it("is true inside the box and false once panned off it", () => {
    expect(isWithinBox(200, 150, v)).toBe(true);
    expect(isWithinBox(-5, 150, v)).toBe(false);
    expect(isWithinBox(200, 400, v)).toBe(false);
  });
  it("honours a margin", () => {
    expect(isWithinBox(-4, 150, v, 4)).toBe(true);
    expect(isWithinBox(-5, 150, v, 4)).toBe(false);
  });
});

describe("splitComments", () => {
  it("separates active from resolved and sorts each oldest-first", () => {
    const list = [
      comment({ id: "b", created_at: "2026-01-02T00:00:00Z", resolved: false }),
      comment({ id: "a", created_at: "2026-01-01T00:00:00Z", resolved: false }),
      comment({ id: "r", created_at: "2026-01-03T00:00:00Z", resolved: true }),
    ];
    const { active, resolved } = splitComments(list);
    expect(active.map((c) => c.id)).toEqual(["a", "b"]);
    expect(resolved.map((c) => c.id)).toEqual(["r"]);
  });
  it("handles an empty list", () => {
    expect(splitComments([])).toEqual({ active: [], resolved: [] });
  });
});

describe("canModifyComment", () => {
  it("lets the project owner modify any comment", () => {
    expect(canModifyComment(comment({ author_email: "someone@x.com", user_id: "other" }), { isOwner: true })).toBe(true);
  });
  it("lets the author modify by matching user id", () => {
    expect(canModifyComment(comment({ user_id: "u1" }), { id: "u1", isOwner: false })).toBe(true);
  });
  it("lets the author modify by matching email, case-insensitively", () => {
    expect(canModifyComment(comment({ author_email: "Alice@X.com" }), { email: "alice@x.com", isOwner: false })).toBe(true);
  });
  it("denies a non-author, non-owner viewer", () => {
    expect(canModifyComment(comment(), { email: "bob@x.com", id: "u2", isOwner: false })).toBe(false);
  });
  it("denies when the viewer has no identifying info", () => {
    expect(canModifyComment(comment(), { isOwner: false })).toBe(false);
  });
});

describe("authorName", () => {
  it("uses the email local part", () => {
    expect(authorName("alice.smith@studio.com")).toBe("alice.smith");
  });
  it("falls back to the raw value when there is no local part", () => {
    expect(authorName("weird")).toBe("weird");
  });
});

describe("timeAgo", () => {
  const base = Date.parse("2026-06-21T12:00:00.000Z");
  it("says 'just now' under 45 seconds", () => {
    expect(timeAgo("2026-06-21T11:59:30.000Z", base)).toBe("just now");
  });
  it("formats minutes, hours and days", () => {
    expect(timeAgo("2026-06-21T11:55:00.000Z", base)).toBe("5m");
    expect(timeAgo("2026-06-21T09:00:00.000Z", base)).toBe("3h");
    expect(timeAgo("2026-06-19T12:00:00.000Z", base)).toBe("2d");
  });
  it("falls back to a date past a week", () => {
    expect(timeAgo("2026-06-01T12:00:00.000Z", base)).not.toMatch(/[hmd]$/);
  });
  it("returns an empty string for an unparseable date", () => {
    expect(timeAgo("not-a-date", base)).toBe("");
  });
});
