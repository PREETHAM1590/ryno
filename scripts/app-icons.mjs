// Draws the app's home-screen icons as PNGs, from the same mark as public/favicon.svg: a white "b" and the
// vermilion dot on graphite. Android needs PNG icons to install the app. Run: node scripts/app-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0x11, 0x12, 0x14];
const FG = [0xff, 0xff, 0xff];
const DOT = [0xe0, 0x3a, 0x12];

// Shapes in the favicon's 32-unit square: the stem and bowl of the b, and the dot.
const stem = (x, y) => x >= 7.5 && x <= 11.7 && y >= 6 && y <= 24.7;
const bowl = (x, y) => {
  const d = Math.hypot((x - 15) / 1.0, (y - 18.2) / 1.0);
  return d <= 6.6 && d >= 3.3;
};
const dot = (x, y) => Math.hypot(x - 25.5, y - 22.8) <= 2.2;

/** Coverage of a shape at one pixel, by 4×4 supersampling. */
function cover(test, px, py, scale, offset) {
  let hits = 0;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = (px + (i + 0.5) / 4 - offset) / scale;
      const y = (py + (j + 0.5) / 4 - offset) / scale;
      if (test(x, y)) hits++;
    }
  return hits / 16;
}

function roundedRect(px, py, size, radius) {
  let hits = 0;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      const x = px + (i + 0.5) / 4;
      const y = py + (j + 0.5) / 4;
      const cx = Math.min(Math.max(x, radius), size - radius);
      const cy = Math.min(Math.max(y, radius), size - radius);
      if (Math.hypot(x - cx, y - cy) <= radius) hits++;
    }
  return hits / 16;
}

/** RGBA pixels. A maskable icon fills the square and keeps the mark inside the middle 60 %. */
function draw(size, maskable) {
  const px = Buffer.alloc(size * size * 4);
  const markSize = maskable ? size * 0.6 : size;
  const scale = markSize / 32;
  const offset = (size - markSize) / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const a = maskable ? 1 : roundedRect(x, y, size, size * (7 / 32));
      const b = Math.max(cover(stem, x, y, scale, offset), cover(bowl, x, y, scale, offset));
      const d = cover(dot, x, y, scale, offset);
      const i = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) px[i + c] = Math.round(BG[c] * (1 - b - d) + FG[c] * b + DOT[c] * d);
      px[i + 3] = Math.round(a * 255);
    }
  return px;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/app/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
]) {
  writeFileSync(new URL(name, out), png(size, draw(size, maskable)));
  console.log(`wrote public/app/${name}`);
}
