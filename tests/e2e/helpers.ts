import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

export const BASE_URL = process.env.BASE_URL ?? "https://architect-loop.vercel.app";

/** One-time manually captured session (see tests/e2e/README.md). */
export const STORAGE_STATE = path.join(__dirname, ".auth", "storageState.json");

export function hasStorageState(): boolean {
  return fs.existsSync(STORAGE_STATE);
}

export const SKIP_NO_SESSION =
  "No saved session at tests/e2e/.auth/storageState.json — run `npm run qa:session`, " +
  "log in once via magic link, then re-run. See tests/e2e/README.md.";

/** API routes that must all answer 401 without a session (matrix A4/J1). */
export const PROTECTED_API_ROUTES: { method: "GET" | "POST"; path: string }[] = [
  { method: "POST", path: "/api/versions" },
  { method: "POST", path: "/api/qc" },
  { method: "POST", path: "/api/engine/jobs" },
  { method: "POST", path: "/api/uploads/sign" },
  { method: "POST", path: "/api/projects" },
  { method: "GET", path: "/api/spend" },
  { method: "GET", path: "/api/projects" },
];

// ---------------------------------------------------------------------------
// Minimal valid PNG generator (no deps) — used as the uploaded "render" so the
// suite never has to ship a binary fixture. Solid mid-gray RGB image.
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function makePng(width = 512, height = 512): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  // scanlines: filter byte 0 + RGB pixels
  const row = Buffer.alloc(1 + width * 3, 0x80);
  row[0] = 0;
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Decode any JWT-looking tokens in a blob and return their payload roles. */
export function jwtRolesIn(text: string): string[] {
  const roles: string[] = [];
  for (const m of text.matchAll(/eyJ[\w-]{10,}\.(eyJ[\w-]{10,})\.[\w-]{20,}/g)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1], "base64url").toString("utf8"));
      if (typeof payload.role === "string") roles.push(payload.role);
    } catch {
      // not a JWT — ignore
    }
  }
  return roles;
}
