import { describe, it, expect } from "vitest";
import { createProjectSchema, recordVersionSchema } from "../validation";

describe("createProjectSchema", () => {
  it("accepts a valid body", () => {
    const r = createProjectSchema.safeParse({
      title: "My Project",
      inputKind: "photoreal_edit",
      sourcePath: "user-id/originals/abc.png",
    });
    expect(r.success).toBe(true);
  });

  it("rejects empty title", () => {
    const r = createProjectSchema.safeParse({
      title: "",
      inputKind: "photoreal_edit",
      sourcePath: "user-id/originals/abc.png",
    });
    expect(r.success).toBe(false);
  });

  it("rejects bad inputKind", () => {
    const r = createProjectSchema.safeParse({
      title: "Test",
      inputKind: "not_a_valid_kind",
      sourcePath: "user-id/originals/abc.png",
    });
    expect(r.success).toBe(false);
  });

  it("rejects empty sourcePath", () => {
    const r = createProjectSchema.safeParse({
      title: "Test",
      inputKind: "lineart_render",
      sourcePath: "",
    });
    expect(r.success).toBe(false);
  });

  it("accepts all valid inputKind values", () => {
    for (const kind of ["photoreal_edit", "lineart_render", "text_in_image"] as const) {
      const r = createProjectSchema.safeParse({ title: "t", inputKind: kind, sourcePath: "p" });
      expect(r.success).toBe(true);
    }
  });
});

describe("recordVersionSchema", () => {
  const valid = {
    projectId: "123e4567-e89b-12d3-a456-426614174000",
    instruction: "warmer lighting",
    modelUsed: "fal-ai/nano-banana-pro/edit",
    qcScore: 0.85,
    falImageUrl: "https://fal.run/files/abc.png",
    costUsd: 0.15,
    passedThreshold: true,
  };

  it("accepts a valid body", () => {
    expect(recordVersionSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects bad UUID for projectId", () => {
    expect(recordVersionSchema.safeParse({ ...valid, projectId: "not-a-uuid" }).success).toBe(false);
  });

  it("rejects non-URL falImageUrl", () => {
    expect(recordVersionSchema.safeParse({ ...valid, falImageUrl: "not-a-url" }).success).toBe(false);
  });

  it("accepts optional parentVersionId when valid UUID", () => {
    const r = recordVersionSchema.safeParse({
      ...valid,
      parentVersionId: "123e4567-e89b-12d3-a456-426614174001",
    });
    expect(r.success).toBe(true);
  });

  it("rejects bad UUID for parentVersionId", () => {
    const r = recordVersionSchema.safeParse({ ...valid, parentVersionId: "bad" });
    expect(r.success).toBe(false);
  });
});
