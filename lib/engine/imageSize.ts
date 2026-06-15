/**
 * Read intrinsic pixel dimensions from raw image header bytes.
 * Supports PNG, JPEG, GIF and WEBP — the formats our renders are persisted as.
 * Returns null when the format isn't recognised or the header is truncated.
 */
export function parseImageSize(buf: Buffer): { w: number; h: number } | null {
  if (buf.length < 24) return null;

  // PNG — 8-byte signature, then IHDR width/height as big-endian uint32.
  if (buf.readUInt32BE(0) === 0x89504e47) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }

  // GIF — logical screen descriptor holds little-endian uint16 width/height.
  if (buf.toString("ascii", 0, 3) === "GIF") {
    return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  }

  // WEBP — RIFF container, dimensions depend on the VP8 variant.
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const format = buf.toString("ascii", 12, 16);
    if (format === "VP8 ") {
      return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    }
    if (format === "VP8L") {
      const bits = buf.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (format === "VP8X") {
      const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { w, h };
    }
    return null;
  }

  // JPEG — scan segments for a Start-Of-Frame marker carrying the dimensions.
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let off = 2;
    while (off + 9 < buf.length) {
      if (buf[off] !== 0xff) {
        off++;
        continue;
      }
      const marker = buf[off + 1];
      const isSof =
        marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        return { h: buf.readUInt16BE(off + 5), w: buf.readUInt16BE(off + 7) };
      }
      off += 2 + buf.readUInt16BE(off + 2);
    }
    return null;
  }

  return null;
}

/** Fetch an image and read its pixel dimensions from the header. */
export async function readImageSize(url: string): Promise<{ w: number; h: number } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return parseImageSize(Buffer.from(await res.arrayBuffer()));
  } catch {
    return null;
  }
}
