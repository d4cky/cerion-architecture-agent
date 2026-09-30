#!/usr/bin/env node
// Render the imagery shown inside the product on the landing page, then compress it.
//   CHROMIUM_PATH=/path/to/chrome node scripts/landing/render-stills.mjs [--only=a,b] [--ss=1] [--out=dir]
// Output (public/landing/stills): <id>.webp/.avif at 1600×1000, <id>-portrait.* where the spec asks,
// <id>-thumb.webp at 400×250, and meta.json (e.g. the masked-edit region, measured from geometry).
// Re-run after changing scripts/landing/renderer/*.
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const only = arg("only")?.split(",");
const out = arg("out") ?? path.join(root, "public/landing/stills");
// Supersampled: rendered at SS× and downscaled with Lanczos, so thin mullions and battens stay clean.
const SS = Number(arg("ss") ?? 2);
await fs.mkdir(out, { recursive: true });

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerion-stills-"));
await build({
  entryPoints: [path.join(root, "scripts/landing/renderer/entry.ts")],
  bundle: true,
  format: "iife",
  outfile: path.join(tmp, "stills.js"),
  tsconfig: path.join(root, "tsconfig.json"),
  logLevel: "warning",
});
await fs.writeFile(path.join(tmp, "index.html"), `<!doctype html><html><body style="margin:0"><script src="stills.js"></script></body></html>`);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
page.on("pageerror", (e) => console.error("[page]", e.message));
page.on("console", (m) => m.type() === "error" && console.error("[page]", m.text()));
await page.goto(`file://${path.join(tmp, "index.html")}`);
await page.waitForFunction(() => typeof window.renderStill === "function", null, { timeout: 60_000 });
const specs = await page.evaluate(() => window.stillSpecs);

const LANDSCAPE = { w: 1600, h: 1000 };
const PORTRAIT = { w: 900, h: 1300 };
const THUMB = { w: 400, h: 250 };
const metaPath = path.join(out, "meta.json");
const meta = JSON.parse(await fs.readFile(metaPath, "utf8").catch(() => "{}"));
let total = 0;

async function write(name, png, size) {
  const img = sharp(png).resize(size.w, size.h, { kernel: "lanczos3" });
  const webp = await img.clone().webp({ quality: 82, effort: 6 }).toBuffer();
  const avif = await img.clone().avif({ quality: 56, effort: 6 }).toBuffer();
  await fs.writeFile(path.join(out, `${name}.webp`), webp);
  await fs.writeFile(path.join(out, `${name}.avif`), avif);
  total += webp.length;
  console.log(name.padEnd(30), `${size.w}×${size.h}`.padEnd(10), `webp ${(webp.length / 1024).toFixed(0)} KB`, `avif ${(avif.length / 1024).toFixed(0)} KB`);
}

for (const spec of specs) {
  if (only && !only.includes(spec.id)) continue;
  const res = await page.evaluate(([id, w, h]) => window.renderStill(id, w, h, false), [spec.id, LANDSCAPE.w * SS, LANDSCAPE.h * SS]);
  const png = Buffer.from(res.png.split(",")[1], "base64");
  await write(spec.id, png, LANDSCAPE);
  if (spec.thumb) {
    const thumb = await sharp(png).resize(THUMB.w, THUMB.h, { kernel: "lanczos3" }).webp({ quality: 78 }).toBuffer();
    await fs.writeFile(path.join(out, `${spec.id}-thumb.webp`), thumb);
    total += thumb.length;
  }
  if (res.mask) meta[spec.id] = { ...(meta[spec.id] ?? {}), mask: res.mask };
  if (spec.portrait) {
    const p = await page.evaluate(([id, w, h]) => window.renderStill(id, w, h, true), [spec.id, PORTRAIT.w * SS, PORTRAIT.h * SS]);
    await write(`${spec.id}-portrait`, Buffer.from(p.png.split(",")[1], "base64"), PORTRAIT);
  }
}
await fs.writeFile(metaPath, JSON.stringify(meta, null, 2) + "\n");
console.log(`total webp ${(total / 1024).toFixed(0)} KB`);
await browser.close();
await fs.rm(tmp, { recursive: true, force: true });
