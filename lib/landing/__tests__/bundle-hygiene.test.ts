import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";

// The landing page is public. Its browser bundle must not carry provider endpoint ids or name the
// companies behind the product — the model registry holds both, so no client component (or anything
// a client component imports) may pull it in. Server components read it through lib/landing/facts.ts.

const ROOT = process.cwd();
const FORBIDDEN_IMPORTS = ["@/lib/engine/models/registry", "@/lib/landing/facts", "@/lib/engine/adapters", "@/lib/falClient"];
const FORBIDDEN_TEXT = [/fal-ai\//, /\bfal\.(ai|run|media)\b/i, /\bGemini\b/, /\bSupabase\b(?! session cookie)/, /Cloudflare/, /\bR2\b/];

function files(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) files(full, acc);
    else if (/\.tsx?$/.test(name) && !full.includes("__tests__")) acc.push(full);
  }
  return acc;
}

/** Follow "@/..." and relative imports from a client entry, collecting every module it reaches. */
function reach(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const src = readFileSync(entry, "utf8");
  // Type-only imports are erased at compile time, so they can't carry anything into the bundle.
  for (const m of src.matchAll(/(?:import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/g)) {
    if (m[1]) continue;
    const spec = m[2];
    let base: string | null = null;
    if (spec.startsWith("@/")) base = join(ROOT, spec.slice(2));
    else if (spec.startsWith(".")) base = resolve(dirname(entry), spec);
    if (!base) continue;
    for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
      try {
        if (statSync(base + ext).isFile()) {
          reach(base + ext, seen);
          break;
        }
      } catch {
        /* try the next extension */
      }
    }
  }
  return seen;
}

const clientEntries = files(join(ROOT, "components/landing")).filter((f) => /^"use client"/.test(readFileSync(f, "utf8")));

describe("landing bundle hygiene", () => {
  it("finds the landing's client components", () => {
    expect(clientEntries.length).toBeGreaterThan(5);
  });

  for (const entry of clientEntries) {
    it(`${entry.slice(ROOT.length + 1)} reaches no provider ids or vendor names`, () => {
      for (const mod of reach(entry)) {
        const src = readFileSync(mod, "utf8");
        for (const imp of FORBIDDEN_IMPORTS) {
          const runtimeImport = new RegExp(`import\\s+(?!type\\s)[^;]*from\\s+"${imp}"`);
          expect(runtimeImport.test(src), `${mod} imports ${imp}`).toBe(false);
        }
        // Comments don't ship; strip them before looking at the text that does.
        const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
        for (const re of FORBIDDEN_TEXT) expect(re.test(code), `${mod} contains ${re}`).toBe(false);
      }
    });
  }
});
