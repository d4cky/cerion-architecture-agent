import { describe, it, expect } from "vitest";
import { normalizeInstruction, findCachedVersion } from "../cache";
import type { RenderVersion } from "@/lib/db/types";

function makeVersion(overrides: Partial<RenderVersion>): RenderVersion {
  return {
    id: "v1",
    project_id: "p1",
    parent_id: null,
    feedback_text: null,
    image_url: "https://example.com/img.png",
    model_used: "fal-ai/nano-banana-pro/edit",
    qc_score: 0.85,
    status: "ready",
    resolution: "draft",
    cost_usd: 0.15,
    created_at: new Date().toISOString(),
    aspect_ratio: null,
    seedream_size: null,
    batch_id: null,
    generator_label: null,
    source: "revise" as const,
    is_winner: true,
    title: null,
    signedUrl: "https://signed.example.com/img.png",
    ...overrides,
  };
}

describe("normalizeInstruction", () => {
  it("lowercases", () => expect(normalizeInstruction("White MARBLE")).toBe("white marble"));
  it("collapses whitespace", () => expect(normalizeInstruction("  warm  lighting  ")).toBe("warm lighting"));
  it("trims edges", () => expect(normalizeInstruction("  hello  ")).toBe("hello"));
});

describe("findCachedVersion", () => {
  it("returns a match when parent + instruction + status align", () => {
    const v = makeVersion({ parent_id: "pid", feedback_text: "white marble island" });
    const hit = findCachedVersion({ parentId: "pid", instruction: "white marble island", versions: [v] });
    expect(hit?.id).toBe("v1");
  });

  it("matches case-insensitively and ignores extra spaces", () => {
    const v = makeVersion({ parent_id: "pid", feedback_text: "White  Marble  Island" });
    const hit = findCachedVersion({ parentId: "pid", instruction: "white marble island", versions: [v] });
    expect(hit?.id).toBe("v1");
  });

  it("returns null when instruction differs", () => {
    const v = makeVersion({ parent_id: "pid", feedback_text: "blue marble island" });
    const hit = findCachedVersion({ parentId: "pid", instruction: "white marble island", versions: [v] });
    expect(hit).toBeNull();
  });

  it("returns null when parent_id differs", () => {
    const v = makeVersion({ parent_id: "other-parent", feedback_text: "white marble island" });
    const hit = findCachedVersion({ parentId: "pid", instruction: "white marble island", versions: [v] });
    expect(hit).toBeNull();
  });

  it("returns null when status is 'generating' (not ready/approved)", () => {
    const v = makeVersion({ parent_id: "pid", feedback_text: "white marble island", status: "generating" });
    const hit = findCachedVersion({ parentId: "pid", instruction: "white marble island", versions: [v] });
    expect(hit).toBeNull();
  });

  it("matches approved versions too", () => {
    const v = makeVersion({ parent_id: "pid", feedback_text: "white marble island", status: "approved" });
    const hit = findCachedVersion({ parentId: "pid", instruction: "white marble island", versions: [v] });
    expect(hit?.id).toBe("v1");
  });

  it("does not reuse a draft cache entry for final renders", () => {
    const draft = makeVersion({ parent_id: "pid", feedback_text: "white marble island", resolution: "draft" });
    const hit = findCachedVersion({
      parentId: "pid",
      instruction: "white marble island",
      resolution: "final",
      versions: [draft],
    });
    expect(hit).toBeNull();
  });

  it("handles undefined parentId (root generation)", () => {
    const v = makeVersion({ parent_id: null, feedback_text: "initial render" });
    const hit = findCachedVersion({ parentId: undefined, instruction: "initial render", versions: [v] });
    expect(hit?.id).toBe("v1");
  });

  it("returns null for empty versions array", () => {
    expect(findCachedVersion({ parentId: "pid", instruction: "test", versions: [] })).toBeNull();
  });

  it("never reuses a cached render when reference images are attached", () => {
    const v = makeVersion({ parent_id: "pid", feedback_text: "swap the chair" });
    expect(
      findCachedVersion({ parentId: "pid", instruction: "swap the chair", versions: [v] })?.id,
    ).toBe("v1");
    expect(
      findCachedVersion({
        parentId: "pid",
        instruction: "swap the chair",
        versions: [v],
        referenceImageUrls: ["https://example.com/chair.png"],
      }),
    ).toBeNull();
  });
});
