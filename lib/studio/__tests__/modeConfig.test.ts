import { describe, it, expect } from "vitest";
import {
  deriveInputKind,
  workflowLabel,
  workflowNeedsImage,
  supportsGeometryLock,
  WORKFLOW_MODES,
  WORKFLOW_ORDER,
} from "../modeConfig";

describe("deriveInputKind", () => {
  it("no image ⇒ concept from a brief (text_to_image)", () => {
    expect(deriveInputKind({ hasImage: false })).toBe("text_to_image");
  });

  it("an image ⇒ refine a render (photoreal_edit) by default", () => {
    expect(deriveInputKind({ hasImage: true })).toBe("photoreal_edit");
  });

  it("an image flagged as a sketch ⇒ render a sketch (lineart_render)", () => {
    expect(deriveInputKind({ hasImage: true, isSketch: true })).toBe("lineart_render");
  });

  it("isSketch is ignored when there is no image", () => {
    expect(deriveInputKind({ hasImage: false, isSketch: true })).toBe("text_to_image");
  });
});

describe("workflow labels & flags", () => {
  it("uses architect-facing labels, not ML terms", () => {
    expect(workflowLabel("photoreal_edit")).toBe("Refine a render");
    expect(workflowLabel("lineart_render")).toBe("Render a sketch");
    expect(workflowLabel("text_to_image")).toBe("Concept from a brief");
  });

  it("only image workflows need a source image", () => {
    expect(workflowNeedsImage("photoreal_edit")).toBe(true);
    expect(workflowNeedsImage("lineart_render")).toBe(true);
    expect(workflowNeedsImage("text_to_image")).toBe(false);
  });

  it("geometry lock applies only where there is existing geometry", () => {
    expect(supportsGeometryLock("photoreal_edit")).toBe(true);
    expect(supportsGeometryLock("lineart_render")).toBe(true);
    expect(supportsGeometryLock("text_to_image")).toBe(false);
  });

  it("every InputType has a config and an order entry", () => {
    for (const kind of WORKFLOW_ORDER) {
      expect(WORKFLOW_MODES[kind]).toBeDefined();
      expect(WORKFLOW_MODES[kind].kind).toBe(kind);
    }
    expect(WORKFLOW_ORDER).toHaveLength(Object.keys(WORKFLOW_MODES).length);
  });
});
