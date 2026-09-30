import { describe, it, expect } from "vitest";
import { createProjectSchema, recordVersionSchema } from "../validation";

describe("createProjectSchema", () => {
  it("accepts a valid body", () => {
    expect(createProjectSchema.safeParse({
      title: "My Project",
      inputKind: "photoreal_edit",
      sourcePath: "user-id/originals/abc.png",
    }).success).toBe(true);
  });

  it("rejects empty title", () => {
    expect(createProjectSchema.safeParse({
      title: "",
      inputKind: "photoreal_edit",
      sourcePath: "user-id/originals/abc.png",
    }).success).toBe(false);
  });

  it("rejects bad inputKind", () => {
    expect(createProjectSchema.safeParse({
      title: "Test",
      inputKind: "not_valid",
      sourcePath: "path",
    }).success).toBe(false);
  });

  it("rejects empty sourcePath", () => {
    expect(createProjectSchema.safeParse({
      title: "Test",
      inputKind: "lineart_render",
      sourcePath: "",
    }).success).toBe(false);
  });

  it("accepts all three inputKind values", () => {
    for (const kind of ["photoreal_edit", "lineart_render", "text_to_image"] as const) {
      expect(createProjectSchema.safeParse({ title: "t", inputKind: kind, sourcePath: "p" }).success).toBe(true);
    }
  });
});

describe("recordVersionSchema", () => {
  process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL = "https://cdn.example.com";
  const valid = {
    projectId: "123e4567-e89b-12d3-a456-426614174000",
    instruction: "warmer lighting",
    modelUsed: "nano-banana-pro",
    qcScore: 0.85,
    imageUrl: "https://cdn.example.com/u/outputs/abc.png",
    costUsd: 0.15,
    passedThreshold: true,
  };

  it("accepts a valid body", () => {
    expect(recordVersionSchema.safeParse(valid).success).toBe(true);
  });

  it("rejects bad UUID for projectId", () => {
    expect(recordVersionSchema.safeParse({ ...valid, projectId: "not-a-uuid" }).success).toBe(false);
  });

  it("rejects non-url imageUrl", () => {
    expect(recordVersionSchema.safeParse({ ...valid, imageUrl: "not-a-url" }).success).toBe(false);
  });

  it("accepts optional parentVersionId when valid UUID", () => {
    expect(recordVersionSchema.safeParse({
      ...valid,
      parentVersionId: "123e4567-e89b-12d3-a456-426614174001",
    }).success).toBe(true);
  });

  it("rejects bad UUID for parentVersionId", () => {
    expect(recordVersionSchema.safeParse({ ...valid, parentVersionId: "bad" }).success).toBe(false);
  });
});
