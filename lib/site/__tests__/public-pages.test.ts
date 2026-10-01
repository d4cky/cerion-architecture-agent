import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// The public site describes its suppliers by category (GDPR Arts. 13–14 allow it); the named list
// is shared with business customers under the DPA. Nothing a visitor can read may name a supplier
// or publish a personal inbox — this test reads the source of every public page and component.

const ROOT = process.cwd();
const PUBLIC_DIRS = ["app/privacy", "app/terms", "app/legal", "app/contact", "app/m", "app/mobile", "components/site", "components/phone", "lib/site", "components/landing"];
const VENDORS = /\b(fal(\.ai|\.run|\.media)?|Supabase|Cloudflare|R2|Gemini|Google|Vertex|Vercel|AWS|Amazon|ByteDance|Replicate|OpenAI|Anthropic)\b/;
const PERSONAL_EMAIL = /[\w.+-]+@(gmail|googlemail|yahoo|hotmail|outlook|icloud|proton(mail)?)\.[a-z.]+/i;

function files(dir: string, acc: string[] = []): string[] {
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return acc;
  }
  for (const name of names) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== "__tests__") files(full, acc);
    } else if (/\.tsx?$/.test(name)) acc.push(full);
  }
  return acc;
}

/** What ships: code and JSX text, without comments (JSX text containing "//" is kept). */
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const publicFiles = PUBLIC_DIRS.flatMap((d) => files(join(ROOT, d)));

describe("public pages", () => {
  it("finds the public pages", () => {
    expect(publicFiles.length).toBeGreaterThan(15);
  });

  it("never name a supplier or publish a personal email address", () => {
    const offenders: string[] = [];
    for (const f of publicFiles) {
      const code = stripComments(readFileSync(f, "utf8"));
      const vendor = code.match(VENDORS);
      if (vendor) offenders.push(`${f.slice(ROOT.length + 1)}: "${vendor[0]}"`);
      const email = code.match(PERSONAL_EMAIL);
      if (email) offenders.push(`${f.slice(ROOT.length + 1)}: ${email[0]}`);
    }
    expect(offenders).toEqual([]);
  });
});
