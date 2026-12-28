/**
 * 零依赖生成 MV3 图标 icon16/48/128.png（RGBA + zlib）。
 * 图案：紫蓝→青绿对角渐变圆角底 + 白色粗体字母 P（5x7 点阵放大）。
 * 运行：node extensions/promptflow-assistant/scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'icons');
mkdirSync(outDir, { recursive: true });

const GLYPH = [
  '11110',
  '10001',
  '10001',
  '11110',
  '10000',
  '10000',
  '10000',
];

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function makePng(size) {
  const px = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;
  const cell = Math.max(1, Math.floor(size * 0.105));
  const gw = 5 * cell;
  const gh = 7 * cell;
  const ox = Math.round((size - gw) / 2) - Math.round(cell * 0.4);
  const oy = Math.round((size - gh) / 2);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const cx = Math.min(Math.max(x, radius), size - 1 - radius);
      const cy = Math.min(Math.max(y, radius), size - 1 - radius);
      const d = Math.hypot(x - cx, y - cy);
      if (d > radius) { px[i + 3] = 0; continue; }
      const t = (x + y) / (2 * size);
      let r, g, b;
      if (t < 0.55) {
        const k = t / 0.55;
        r = 0x5b + (0x7c - 0x5b) * k; g = 0x6b + (0x5c - 0x6b) * k; b = 0xff;
      } else {
        const k = (t - 0.55) / 0.45;
        r = 0x7c + (0x34 - 0x7c) * k; g = 0x5c + (0xe0 - 0x5c) * k; b = 0xff + (0xa1 - 0xff) * k;
      }
      const gx = Math.floor((x - ox) / cell);
      const gy = Math.floor((y - oy) / cell);
      const onGlyph = gx >= 0 && gx < 5 && gy >= 0 && gy < 7 && GLYPH[gy][gx] === '1';
      if (onGlyph) { r = 255; g = 255; b = 255; }
      px[i] = Math.round(r); px[i + 1] = Math.round(g); px[i + 2] = Math.round(b); px[i + 3] = 255;
    }
  }
  const stride = size * 4;
  const raw = Buffer.alloc(size * (stride + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    px.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(join(outDir, `icon${size}.png`), png);
  console.log('wrote', `icon${size}.png`, png.length, 'bytes');
}

[16, 48, 128].forEach(makePng);
