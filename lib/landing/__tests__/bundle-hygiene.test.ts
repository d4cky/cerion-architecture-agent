import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";

// The landing page is public. Its browser bundle must not carry provider endpoint ids or name the
// companies behind the product — the model registry holds both, so no client component (or anything
// a client component imports) may pull it in. Server components read it through lib/landing/facts.ts.

const ROOT = process.cwd();
const FORBIDDEN_IMPORTS = ["@/lib/engine/models/registry", "@/lib/landing/facts", "@/lib/engine/adapters", "@/lib/engine/providers"];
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

// The signed-in app is private, but anyone can open DevTools on it. Nothing a browser loads may
// name the image provider or reach the server-only provider layer: models are neutral keys, every
// call goes through /api/engine/jobs, and outputs come back on our own CDN.
const PROVIDER_MODULES = [/@\/lib\/engine\/providers/, /@\/lib\/engine\/gateway/, /@\/lib\/engine\/serverAdapters/, /@fal-ai\//, /\.\.?\/(?:providers|gateway|serverAdapters)\b/];
const PROVIDER_TEXT = [/fal-ai\//, /\bfal\.(ai|run|media)\b/i, /\bFAL_KEY\b/, /\/api\/fal\b/];

const appClientEntries = ["app", "components", "hooks", "lib"]
  .flatMap((d) => files(join(ROOT, d)))
  .filter((f) => /^"use client"/.test(readFileSync(f, "utf8")));

describe("app bundle hygiene", () => {
  it("finds the app's client components", () => {
    expect(appClientEntries.length).toBeGreaterThan(40);
  });

  it("no client-reachable module imports the provider layer or names the provider", () => {
    const offenders: string[] = [];
    const reached = new Set<string>();
    for (const entry of appClientEntries) reach(entry, reached);
    for (const mod of reached) {
      const src = readFileSync(mod, "utf8");
      for (const m of src.matchAll(/(?:import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/g)) {
        if (!m[1] && PROVIDER_MODULES.some((re) => re.test(m[2]))) offenders.push(`${mod.slice(ROOT.length + 1)} imports ${m[2]}`);
      }
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      for (const re of PROVIDER_TEXT) if (re.test(code)) offenders.push(`${mod.slice(ROOT.length + 1)} contains ${re}`);
    }
    expect(offenders).toEqual([]);
  });
});

// What each model costs us is server-side only (lib/engine/models/costs.ts): users see credits, and
// our prices per model must not be readable from any bundle a browser loads.
describe("our costs stay on the server", () => {
  it("no client-reachable module imports the cost table or carries a dollar price per model", () => {
    const offenders: string[] = [];
    const reached = new Set<string>();
    for (const entry of [...appClientEntries, ...clientEntries]) reach(entry, reached);
    for (const mod of reached) {
      const src = readFileSync(mod, "utf8");
      for (const m of src.matchAll(/(?:import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/g)) {
        if (!m[1] && (/@\/lib\/engine\/models\/costs/.test(m[2]) || /^\.\.?\/(?:models\/)?costs$/.test(m[2]))) {
          offenders.push(`${mod.slice(ROOT.length + 1)} imports ${m[2]}`);
        }
      }
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      if (/costUsd:\s*0\.\d/.test(code)) offenders.push(`${mod.slice(ROOT.length + 1)} carries a dollar price`);
    }
    expect(offenders).toEqual([]);
  });
});
