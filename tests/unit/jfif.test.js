import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJfifDensity, setJfifDensity } from '../../src/jfif.js';

// SOI, JFIF APP0 (units 0, density 1:1), DQT stub, SOS stub, EOI
const withJfif = () => new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xdb, 0x00, 0x04, 0x00, 0x00,
  0xff, 0xda, 0x00, 0x02, 0x11, 0x22,
  0xff, 0xd9,
]);

// SOI, EXIF APP1 (no JFIF), SOS stub, EOI
const exifOnly = () => new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00,
  0xff, 0xda, 0x00, 0x02, 0x11, 0x22,
  0xff, 0xd9,
]);

test('patches an existing JFIF header to 300x300 dpi in place', () => {
  const src = withJfif();
  const out = setJfifDensity(src, 300);
  assert.equal(out.length, src.length);
  assert.deepEqual(readJfifDensity(out), { units: 1, x: 300, y: 300 });
  // bytes 13..17: units=1, X=0x012C, Y=0x012C
  assert.deepEqual([...out.subarray(13, 18)], [1, 0x01, 0x2c, 0x01, 0x2c]);
  // nothing else changed, and the input is untouched
  assert.deepEqual([...out.subarray(18)], [...src.subarray(18)]);
  assert.deepEqual(readJfifDensity(src), { units: 0, x: 1, y: 1 });
});

test('inserts a JFIF header after SOI when there is none', () => {
  const src = exifOnly();
  assert.equal(readJfifDensity(src), null);
  const out = setJfifDensity(src, 300);
  assert.equal(out.length, src.length + 18);
  assert.deepEqual([...out.subarray(0, 4)], [0xff, 0xd8, 0xff, 0xe0]);
  assert.deepEqual(readJfifDensity(out), { units: 1, x: 300, y: 300 });
  assert.deepEqual([...out.subarray(20)], [...src.subarray(2)]);
});

test('other densities and bad input', () => {
  assert.deepEqual(readJfifDensity(setJfifDensity(withJfif(), 600)), { units: 1, x: 600, y: 600 });
  assert.throws(() => setJfifDensity(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), /not a JPEG/);
  assert.throws(() => setJfifDensity(withJfif(), 0), /bad DPI/);
});

test('accepts an ArrayBuffer', () => {
  const out = setJfifDensity(withJfif().buffer, 300);
  assert.ok(out instanceof Uint8Array);
  assert.deepEqual(readJfifDensity(out), { units: 1, x: 300, y: 300 });
});
