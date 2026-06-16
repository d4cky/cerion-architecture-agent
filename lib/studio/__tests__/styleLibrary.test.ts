import { describe, it, expect } from "vitest";
import { addStyle, removeStyle, updateStyle, type SavedStyle } from "../styleLibrary";

function style(over: Partial<SavedStyle>): SavedStyle {
  return { id: "1", name: "Dusk", aspectRatio: "16:9", seedreamSize: "landscape_16_9", geometryLock: true, ...over };
}

describe("addStyle", () => {
  it("prepends the new style (newest first)", () => {
    const out = addStyle([style({ id: "a", name: "A" })], style({ id: "b", name: "B" }));
    expect(out.map((s) => s.id)).toEqual(["b", "a"]);
  });

  it("replaces an existing style with the same name (case-insensitive)", () => {
    const list = [style({ id: "a", name: "Golden Hour", geometryLock: false })];
    const out = addStyle(list, style({ id: "b", name: "golden hour", geometryLock: true }));
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe("b");
    expect(out[0].geometryLock).toBe(true);
  });
});

describe("removeStyle", () => {
  it("removes by id", () => {
    const list = [style({ id: "a", name: "A" }), style({ id: "b", name: "B" })];
    expect(removeStyle(list, "a").map((s) => s.id)).toEqual(["b"]);
  });

  it("is a no-op for an unknown id", () => {
    const list = [style({ id: "a", name: "A" })];
    expect(removeStyle(list, "zzz")).toHaveLength(1);
  });
});

describe("updateStyle", () => {
  it("patches name, note, geometry and framing of the matching style only", () => {
    const list = [style({ id: "a", name: "A" }), style({ id: "b", name: "B" })];
    const out = updateStyle(list, "a", { name: "A2", note: "exposed concrete", geometryLock: false, aspectRatio: "1:1" });
    expect(out[0]).toMatchObject({ id: "a", name: "A2", note: "exposed concrete", geometryLock: false, aspectRatio: "1:1" });
    expect(out[1]).toEqual(list[1]);
  });

  it("is a no-op for an unknown id", () => {
    const list = [style({ id: "a", name: "A" })];
    expect(updateStyle(list, "zzz", { name: "X" })).toEqual(list);
  });
});
