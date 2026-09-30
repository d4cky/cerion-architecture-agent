#!/usr/bin/env node
// Download the real renders the landing page replays (lib/landing/session.ts) from the product's R2
// CDN and compress them for the web: <id>.webp + .avif at 1600 px wide, <id>-thumb.webp at 400 px.
//
//   node scripts/landing/fetch-renders.mjs --base=https://<your R2 public base URL>
//
// Without --base, the CDN base is read from the deployed app (the preconnect link in its <head>).
// The renders belong to the account whose owner agreed to feature them; keep this list in step
// with lib/landing/session.ts (RENDER_PREFIX and the render ids).
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const out = path.join(root, "public/landing/real");
const APP = "https://architect-loop.vercel.app";
const PREFIX = "e32bddde-8ecd-4a26-8077-83c0f4c0a949/ea84c054-59b4-42b6-ae98-0ab7da58833a";
const IDS = [
  "570058b3-8e9c-4993-97a0-1538659898e6",
  "6a9d8595-d5db-48c0-8c1f-883ed7c26d50",
  "944891d9-2aea-45a6-ab8c-48fbe1904ffd",
  "56028ec9-a70c-455f-985b-e9bf3db4f330",
  "a7471425-a20e-4d39-a534-ef75bb9071a3",
  "62e09998-785f-4ccd-adb0-08f4177a7492",
];

const argBase = process.argv.find((a) => a.startsWith("--base="))?.slice(7);
async function cdnBase() {
  if (argBase) return argBase.replace(/\/+$/, "");
  const html = await (await fetch(`${APP}/login`)).text();
  const m = html.match(/<link rel="preconnect" href="(https:\/\/[^"]+)"/);
  if (!m) throw new Error("Couldn't find the CDN base on the deployed app — pass --base=https://…");
  return m[1].replace(/\/+$/, "");
}

await fs.mkdir(out, { recursive: true });
const base = await cdnBase();
console.log("CDN:", base);
let total = 0;
for (const id of IDS) {
  const res = await fetch(`${base}/${PREFIX}/${id}.png`);
  if (!res.ok) throw new Error(`${id}: HTTP ${res.status}`);
  const src = Buffer.from(await res.arrayBuffer());
  const full = sharp(src).resize({ width: 1600, withoutEnlargement: true });
  const webp = await full.clone().webp({ quality: 80, effort: 6 }).toBuffer();
  const avif = await full.clone().avif({ quality: 55, effort: 6 }).toBuffer();
  const thumb = await sharp(src).resize({ width: 400 }).webp({ quality: 76 }).toBuffer();
  await fs.writeFile(path.join(out, `${id}.webp`), webp);
  await fs.writeFile(path.join(out, `${id}.avif`), avif);
  await fs.writeFile(path.join(out, `${id}-thumb.webp`), thumb);
  total += webp.length + thumb.length;
  console.log(id, `src ${(src.length / 1024).toFixed(0)} KB → webp ${(webp.length / 1024).toFixed(0)} KB, avif ${(avif.length / 1024).toFixed(0)} KB`);
}
// next.config.ts switches the landing page to these local copies when the manifest exists.
await fs.writeFile(path.join(out, "manifest.json"), JSON.stringify({ prefix: PREFIX, ids: IDS }, null, 2) + "\n");
console.log(`total webp ${(total / 1024).toFixed(0)} KB`);
