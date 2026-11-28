import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boundedSize, clampCrop, defaultCrop, MAX_SCALE, panCrop, sourceRect, zoomCrop,
} from '../../src/geometry.js';

const img = { w: 800, h: 1000 }; // 4:5
const wallet = { w: 600, h: 900 };

test('default crop is a centred cover fit', () => {
  const r = sourceRect(img, wallet, defaultCrop());
  assert.equal(r.s, 0.9);
  assert.equal(r.sh, 1000);
  assert.ok(Math.abs(r.sw - 666.667) < 0.01);
  assert.ok(Math.abs(r.sx - 66.667) < 0.01);
  assert.equal(r.sy, 0);
});

test('source rect is clamped inside the image', () => {
  const r = sourceRect(img, wallet, { cx: 0, cy: 1, scale: 1 });
  assert.equal(r.sx, 0);
  assert.equal(r.sy, 0);
  const z = sourceRect(img, wallet, { cx: 1, cy: 1, scale: 2 });
  assert.ok(Math.abs(z.sx + z.sw - 800) < 1e-9);
  assert.ok(Math.abs(z.sy + z.sh - 1000) < 1e-9);
});

test('dragging right moves the photo right (crop centre left), clamped at the edge', () => {
  const c = panCrop(img, wallet, defaultCrop(), 30, 0);
  assert.ok(c.cx < 0.5);
  // 30 cell px at s=0.9 is 33.33 image px
  assert.ok(Math.abs((0.5 - c.cx) * 800 - 33.333) < 0.01);
  const far = panCrop(img, wallet, defaultCrop(), 10000, 10000);
  assert.ok(Math.abs(far.cx * 800 - 666.667 / 2) < 0.01);
  assert.equal(far.cy, 0.5); // no vertical room at scale 1
});

test('zoom is bounded and keeps the centre when possible', () => {
  const z = zoomCrop(img, wallet, defaultCrop(), 2);
  assert.equal(z.scale, 2);
  assert.equal(z.cx, 0.5);
  assert.equal(zoomCrop(img, wallet, defaultCrop(), 0.1).scale, 1);
  assert.equal(zoomCrop(img, wallet, defaultCrop(), 1000).scale, MAX_SCALE);
});

test('clampCrop pulls an out-of-range centre back', () => {
  const c = clampCrop(img, { w: 600, h: 600 }, { cx: -5, cy: 9, scale: 1, rotation: 0 });
  assert.equal(c.cx, 0.5);
  assert.equal(c.cy, 0.6);
});

test('boundedSize caps the long edge at 4096', () => {
  assert.deepEqual(boundedSize(4000, 3000), { w: 4000, h: 3000, scaled: false });
  assert.deepEqual(boundedSize(8192, 6144), { w: 4096, h: 3072, scaled: true });
  assert.deepEqual(boundedSize(3024, 4032 * 2), { w: 1536, h: 4096, scaled: true });
});
