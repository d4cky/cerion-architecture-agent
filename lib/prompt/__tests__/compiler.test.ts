import { describe, it, expect } from "vitest";
import {
  ArchitecturalPromptSchema,
  COMPILER_RESPONSE_SCHEMA,
  buildCompilerPrompt,
  parseCompilerOutput,
  fallbackCompile,
  type CompilerInput,
} from "../compiler";
import type { KbEntry } from "../knowledgeBase";

function entry(term: string, prompt: string, category: KbEntry["category"]): KbEntry {
  return { term, prompt, keywords: [term], category };
}

const baseInput = (over: Partial<CompilerInput> = {}): CompilerInput => ({
  rawInput: "make the kitchen feel modern with marble counters",
  inputKind: "photoreal_edit",
  geometryLock: true,
  ...over,
});

const validObject = {
  structuralCore: "Preserve existing geometry; open-plan kitchen.",
  materialPalette: ["Polished Carrara marble countertops", "Matte black steel"],
  lightingEnvironment: "3000K warm under-cabinet LED, overcast daylight",
  contextFoliage: "",
  cameraComposition: "Eye-level wide-angle, corrected verticals",
  optimizedFluxPrompt: "modern kitchen, carrara marble counters, matte black steel, 3000K warm light",
};

describe("buildCompilerPrompt", () => {
  it("includes the raw user request and input mode", () => {
    const p = buildCompilerPrompt(baseInput(), []);
    expect(p).toContain("make the kitchen feel modern");
    expect(p).toContain("photoreal_edit");
  });

  it("states geometry is locked and forbids new structure when geometryLock is true", () => {
    const p = buildCompilerPrompt(baseInput({ geometryLock: true }), []);
    expect(p).toMatch(/LOCKED/);
    expect(p).toMatch(/must NOT change/);
  });

  it("allows free structure when geometryLock is false", () => {
    expect(buildCompilerPrompt(baseInput({ geometryLock: false }), [])).toMatch(/FREE/);
  });

  it("weaves KB vocabulary, brief tags and project context only when provided", () => {
    const p = buildCompilerPrompt(
      baseInput({ brief: ["minimalist"], projectContext: "v1 used oak floors" }),
      [entry("marble", "polished marble with veining", "material")],
    );
    expect(p).toContain("polished marble with veining");
    expect(p).toContain("minimalist");
    expect(p).toContain("oak floors");
  });
});

describe("COMPILER_RESPONSE_SCHEMA", () => {
  it("declares every Zod field as required", () => {
    const zodKeys = Object.keys(ArchitecturalPromptSchema.shape).sort();
    expect([...COMPILER_RESPONSE_SCHEMA.required].sort()).toEqual(zodKeys);
    expect(Object.keys(COMPILER_RESPONSE_SCHEMA.properties).sort()).toEqual(zodKeys);
  });
});

describe("parseCompilerOutput", () => {
  it("parses clean JSON", () => {
    expect(parseCompilerOutput(JSON.stringify(validObject))).toMatchObject(validObject);
  });

  it("strips ```json fences", () => {
    const fenced = "```json\n" + JSON.stringify(validObject) + "\n```";
    expect(parseCompilerOutput(fenced)).toMatchObject({ materialPalette: validObject.materialPalette });
  });

  it("extracts the outermost object when wrapped in prose", () => {
    const noisy = `Here you go: ${JSON.stringify(validObject)} hope that helps`;
    expect(parseCompilerOutput(noisy)).not.toBeNull();
  });

  it("returns null for empty, garbage, or schema-violating input", () => {
    expect(parseCompilerOutput("")).toBeNull();
    expect(parseCompilerOutput("not json at all")).toBeNull();
    expect(parseCompilerOutput(JSON.stringify({ structuralCore: 1 }))).toBeNull();
  });

  it("caps an over-long optimizedFluxPrompt", () => {
    const huge = { ...validObject, optimizedFluxPrompt: "x".repeat(5000) };
    const out = parseCompilerOutput(JSON.stringify(huge));
    expect(out!.optimizedFluxPrompt.length).toBeLessThanOrEqual(1500);
  });
});

describe("fallbackCompile", () => {
  it("buckets KB entries into the structured blocks by category", () => {
    const kb = [
      entry("marble", "polished marble with veining", "material"),
      entry("overcast", "soft diffuse overcast lighting", "lighting"),
      entry("wide angle", "wide-angle architectural lens", "camera"),
    ];
    const out = fallbackCompile(baseInput(), kb);
    expect(out.materialPalette).toContain("polished marble with veining");
    expect(out.lightingEnvironment).toContain("overcast");
    expect(out.cameraComposition).toContain("wide-angle architectural lens");
    expect(out.optimizedFluxPrompt.length).toBeGreaterThan(0);
  });

  it("restates a preservation directive when geometry is locked", () => {
    expect(fallbackCompile(baseInput({ geometryLock: true }), []).structuralCore).toMatch(/Preserve/i);
  });

  it("uses sensible defaults when no KB matched", () => {
    const out = fallbackCompile(baseInput(), []);
    expect(out.lightingEnvironment.length).toBeGreaterThan(0);
    expect(out.cameraComposition.length).toBeGreaterThan(0);
    // Always a schema-valid object.
    expect(ArchitecturalPromptSchema.safeParse(out).success).toBe(true);
  });
});
