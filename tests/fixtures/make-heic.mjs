// Regenerates tests/fixtures/quadrants.heic, a synthetic test image (no photo
// of anyone): 320x400 px, quadrants red / green / blue / yellow (TL, TR, BL,
// BR) with a 40x40 black square at the centre.
//
//   node tests/fixtures/make-heic.mjs [path/to/heif-enc]
//
// Needs libheif's `heif-enc` with the x265 encoder (on NixOS:
// `nix shell nixpkgs#libheif.bin`). The PNG source is written to a temp dir.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 320;
const H = 400;
const COLORS = { tl: [220, 30, 30], tr: [30, 170, 60], bl: [30, 60, 210], br: [235, 200, 30] };

function pixel(x, y) {
  if (Math.abs(x - W / 2) < 20 && Math.abs(y - H / 2) < 20) return [0, 0, 0];
  const top = y < H / 2;
  const left = x < W / 2;
  return COLORS[(top ? 't' : 'b') + (left ? 'l' : 'r')];
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y += 1) {
  raw[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x += 1) {
    const [r, g, b] = pixel(x, y);
    const o = y * (W * 3 + 1) + 1 + x * 3;
    raw[o] = r; raw[o + 1] = g; raw[o + 2] = b;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr.set([8, 2, 0, 0, 0], 8); // 8-bit RGB
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
]);

const tmp = mkdtempSync(join(tmpdir(), 'photosheet-heic-'));
try {
  const src = join(tmp, 'quadrants.png');
  writeFileSync(src, png);
  const out = new URL('./quadrants.heic', import.meta.url).pathname;
  execFileSync(process.argv[2] || 'heif-enc', ['-e', 'x265', '-q', '90', '-o', out, src], { stdio: 'inherit' });
  console.log(`wrote ${out}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
