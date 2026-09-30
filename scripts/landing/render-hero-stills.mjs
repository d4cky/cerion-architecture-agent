#!/usr/bin/env node
// Render the hero's stills — what phones, tablets and reduced motion see instead of the live WebGL
// scene — from the same model and story (lib/landing/hero/*), then compress them.
//
//   CHROMIUM_PATH=/path/to/chrome node scripts/landing/render-hero-stills.mjs [--ss=2]
//   … --preview=0,0.3,0.7 --out=/tmp/frames   (raw PNG frames at arbitrary progress, for tuning)
//   … --closeups --out=/tmp/frames             (the finished render from close cameras, for detail work)
//
// Output (public/landing/hero): <stage>.webp/.avif at 1600×1000, <stage>-portrait.* at 1080×2160, and
// og.jpg (1200×630, the finished render) for link previews.
// Re-run after changing lib/landing/hero/*.
import { build } from "esbuild";
import { chromium } from "@playwright/test";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const out = arg("out") ?? path.join(root, "public/landing/hero");
const preview = arg("preview")?.split(",").map(Number);
// Supersampled: rendered at SS× and downscaled with Lanczos, so thin mullions and linework stay clean.
const SS = Number(arg("ss") ?? 2);
await fs.mkdir(out, { recursive: true });

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "cerion-hero-"));
await build({
  entryPoints: [path.join(root, "scripts/landing/hero-stills.entry.ts")],
  bundle: true,
  format: "iife",
  outfile: path.join(tmp, "hero.js"),
  tsconfig: path.join(root, "tsconfig.json"),
  logLevel: "warning",
});
await fs.writeFile(path.join(tmp, "index.html"), `<!doctype html><html><body style="margin:0"><script src="hero.js"></script></body></html>`);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
page.on("pageerror", (e) => console.error("[page]", e.message));
page.on("console", (m) => m.type() === "error" && console.error("[page]", m.text()));
await page.goto(`file://${path.join(tmp, "index.html")}`);
await page.waitForFunction(() => typeof window.renderHeroFrame === "function", null, { timeout: 60_000 });

const frame = async (p, world, w, h, sweep = null, cameraP = p, shift = true, camera = undefined) =>
  Buffer.from((await page.evaluate((a) => window.renderHeroFrame(...a), [p, world, w, h, sweep, cameraP, shift, camera])).split(",")[1], "base64");

// Close cameras on the furnished rooms, the deck and the trees (metres, the pavilion's frame).
const CLOSEUPS = {
  living: { position: [-10.5, 2.1, 13], target: [-15.5, 1.1, -1.5], fov: 42 },
  dining: { position: [-1.5, 2.4, 12.5], target: [-2.5, 1.1, -2.5], fov: 48 },
  kitchen: { position: [6.5, 2.3, 9.5], target: [5, 1.2, -4], fov: 46 },
  deckWest: { position: [-15.5, 2.6, 17], target: [-22.5, 0.9, 5.5], fov: 44 },
  deckEast: { position: [13, 3.2, 17.5], target: [20, 0.9, 3], fov: 48 },
  bedroom: { position: [-5.5, 7.2, 25], target: [-6, 5.4, 13.5], fov: 42 },
  trees: { position: [-4, 7, 46], target: [4, 7, -40], fov: 55 },
};

// The landing's example project (lib/landing/session.ts): one building revised the way a studio
// would — light, view, material — every image from the same model and, bar the aerial, one camera,
// so the linework lines up with the renders.
const DEMO = [
  { name: "day", mood: "day" },
  { name: "golden", mood: "golden" },
  { name: "aerial", mood: "golden", view: "aerial" },
  { name: "aerial-overcast", mood: "overcast", view: "aerial" },
  { name: "dusk", mood: "dusk" },
  { name: "blue-hour", mood: "blueHour" },
  { name: "charred", mood: "day", cladding: "#2b2622" },
  { name: "lines", world: 0 },
];

if (process.argv.includes("--demo")) {
  const demoOut = arg("out") ?? path.join(root, "public/landing/demo");
  await fs.mkdir(demoOut, { recursive: true });
  await build({ entryPoints: [path.join(root, "lib/landing/hero/story.ts")], bundle: true, format: "esm", outfile: path.join(tmp, "story.mjs"), logLevel: "warning" });
  const { heroCamera, heroOrbitAt } = await import(path.join(tmp, "story.mjs"));
  const W = Number(arg("width") ?? 1600);
  const H = Math.round((W * 9) / 16);
  const views = {
    eye: { ...heroCamera({ ...heroOrbitAt(1), distance: 50 }, 16 / 9), shiftY: 0 },
    aerial: { ...heroCamera({ azimuth: 26, elevation: 21, distance: 66, shift: 0 }, 16 / 9), shiftY: 0 },
  };
  const only = arg("only")?.split(",");
  let total = 0;
  for (const d of DEMO.filter((x) => !only || only.includes(x.name))) {
    const png = Buffer.from(
      (
        await page.evaluate(
          (a) => window.renderHeroFrame(...a),
          [d.world === 0 ? 0 : 1, d.world ?? 1, W * SS, H * SS, null, 1, false, views[d.view ?? "eye"], d.mood ?? "dusk", d.cladding ?? null],
        )
      ).split(",")[1],
      "base64",
    );
    // The linework becomes accent-orange lines on transparency, to lay over any version. Thickened
    // before downscaling (it's shown card-sized, where hairlines would vanish) and kept at 1280 px.
    const asLines = async (w, h) => {
      // Lines only (a hard threshold drops the stage and its haze), then widened by a blur.
      const thick = await sharp(png).greyscale().threshold(96).blur(SS).linear(3.2, 0).toBuffer();
      const alpha = await sharp(thick).resize(w, h, { kernel: "lanczos3" }).greyscale().linear(0.92, 0).raw().toBuffer();
      return sharp({ create: { width: w, height: h, channels: 3, background: "#ff5722" } }).joinChannel(alpha, { raw: { width: w, height: h, channels: 1 } });
    };
    const img = d.name === "lines" ? await asLines(1280, 720) : sharp(png).resize(W, H, { kernel: "lanczos3" });
    const webp = await img.clone().webp({ quality: 80, alphaQuality: 90, effort: 6 }).toBuffer();
    const avif = await img.clone().avif({ quality: 55, effort: 6 }).toBuffer();
    const thumb = await (d.name === "lines" ? await asLines(480, 270) : sharp(png).resize(480, 270, { kernel: "lanczos3" })).webp({ quality: 76 }).toBuffer();
    await fs.writeFile(path.join(demoOut, `${d.name}.webp`), webp);
    await fs.writeFile(path.join(demoOut, `${d.name}.avif`), avif);
    await fs.writeFile(path.join(demoOut, `${d.name}-thumb.webp`), thumb);
    total += webp.length + avif.length + thumb.length;
    console.log(d.name.padEnd(16), `webp ${(webp.length / 1024).toFixed(0)} KB`, `avif ${(avif.length / 1024).toFixed(0)} KB`, `thumb ${(thumb.length / 1024).toFixed(0)} KB`);
  }
  console.log(`total ${(total / 1024).toFixed(0)} KB`);
} else if (process.argv.includes("--closeups")) {
  for (const [name, camera] of Object.entries(CLOSEUPS)) {
    const png = await frame(1, 1, 1600, 1000, null, 1, false, camera);
    await sharp(png).jpeg({ quality: 88 }).toFile(path.join(out, `closeup-${name}.jpg`));
    console.log("closeup", name);
  }
} else if (preview) {
  // Tuning mode: the live scene's frame at each progress value (sweep included), 1440×900.
  const { sweepAt, worldAt } = await import(path.join(tmp, "story.mjs")).catch(async () => {
    await build({ entryPoints: [path.join(root, "lib/landing/hero/story.ts")], bundle: true, format: "esm", outfile: path.join(tmp, "story.mjs"), logLevel: "warning" });
    return import(path.join(tmp, "story.mjs"));
  });
  for (const p of preview) {
    const png = await frame(p, worldAt(p), 1440, 900, sweepAt(p));
    await fs.writeFile(path.join(out, `frame-${p.toFixed(3)}.png`), png);
    console.log("frame", p);
  }
} else {
  const LANDSCAPE = { w: 1600, h: 1000 };
  const PORTRAIT = { w: 1080, h: 2160 };
  let total = 0;
  const write = async (name, png, size) => {
    const img = sharp(png).resize(size.w, size.h, { kernel: "lanczos3" });
    const webp = await img.clone().webp({ quality: 82, effort: 6 }).toBuffer();
    const avif = await img.clone().avif({ quality: 56, effort: 6 }).toBuffer();
    await fs.writeFile(path.join(out, `${name}.webp`), webp);
    await fs.writeFile(path.join(out, `${name}.avif`), avif);
    total += webp.length;
    console.log(name.padEnd(22), `${size.w}×${size.h}`.padEnd(10), `webp ${(webp.length / 1024).toFixed(0)} KB`, `avif ${(avif.length / 1024).toFixed(0)} KB`);
  };
  const cam = await page.evaluate(() => window.stillCameraP);
  for (const still of await page.evaluate(() => window.heroStills)) {
    // Centred (no lens shift): the page shifts the picture itself, so one still serves every scroll position.
    const landscape = await frame(still.p, still.world, LANDSCAPE.w * SS, LANDSCAPE.h * SS, null, cam, false);
    await write(still.id, landscape, LANDSCAPE);
    if (still.id === "render") {
      await sharp(landscape).resize(1200, 630, { kernel: "lanczos3", position: "centre" }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, "og.jpg"));
    }
    await write(`${still.id}-portrait`, await frame(still.p, still.world, PORTRAIT.w * SS, PORTRAIT.h * SS, null, cam, false), PORTRAIT);
  }
  console.log(`total webp ${(total / 1024).toFixed(0)} KB`);
}
await browser.close();
await fs.rm(tmp, { recursive: true, force: true });
