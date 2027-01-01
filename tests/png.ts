// PNG files as browsers write them, to and from red, green and blue: what compare.ts needs of them, and no more.

import zlib from "node:zlib";

export interface Picture { width: number; height: number; /** Three bytes a pixel, row by row. */ rgb: Uint8Array }

export function readPng(file: Buffer): Picture {
  const packed: Buffer[] = [];
  let width = 0, height = 0, n = 0;
  for (let at = 8; at < file.length; at += 12 + file.readUInt32BE(at)) {
    const kind = file.toString("latin1", at + 4, at + 8), data = file.subarray(at + 8, at + 8 + file.readUInt32BE(at));
    if (kind === "IDAT") packed.push(data);
    if (kind !== "IHDR") continue;
    [width, height, n] = [data.readUInt32BE(0), data.readUInt32BE(4), ({ 2: 3, 6: 4 } as Record<number, number>)[data[9]]];
    if (data[8] !== 8 || !n || data[12]) throw new Error("a PNG of another kind than browsers write");
  }
  const raw = zlib.inflateSync(Buffer.concat(packed)), long = width * n, rgb = new Uint8Array(width * height * 3), row = new Uint8Array(long), above = new Uint8Array(long);
  for (let y = 0; y < height; y++) {
    const from = y * (long + 1), how = raw[from];
    for (let i = 0; i < long; i++) {
      const a = i < n ? 0 : row[i - n], b = above[i], c = i < n ? 0 : above[i - n], p = a + b - c, [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      row[i] = raw[from + 1 + i] + (how === 0 ? 0 : how === 1 ? a : how === 2 ? b : how === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
    }
    above.set(row);
    for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) rgb[(y * width + x) * 3 + k] = row[x * n + k];
  }
  return { width, height, rgb };
}

export function writePng({ width, height, rgb }: Picture): Buffer {
  const raw = Buffer.alloc(height * (width * 3 + 1)), head = Buffer.alloc(13);
  for (let y = 0; y < height; y++) raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (width * 3 + 1) + 1);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8);
  const chunk = (kind: string, data: Buffer) => { const out = Buffer.alloc(12 + data.length); out.writeUInt32BE(data.length, 0); out.write(kind, 4, "latin1"); data.copy(out, 8); out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + data.length)), 8 + data.length); return out; };
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}
