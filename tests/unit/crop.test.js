// Face crop math, checked against hand-computed cases. US 2 x 2 in rule at
// 300 DPI: head target 1 3/16 in = 356.25 px, eye line target 1 1/4 in =
// 375 px above the bottom of a 600 px cell (y = 225 from the top), allowed eye
// band 337.5..412.5 px above the bottom.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateCrown, faceFrame, faceRule, faceSafeCrop, passportCrop } from '../../src/face/crop.js';
import { clampCrop, imageToCell, minScaleFor, panCrop } from '../../src/geometry.js';
import { getLayout } from '../../src/layouts.js';

const near = (a, b, tol = 1e-3, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what} ${a} != ${b} (±${tol})`);
const US = faceRule(getLayout('passport-us'));
const CELL = { w: 600, h: 600 };

test('faceRule converts the layouts\' inch rules to 300-DPI px', () => {
  assert.deepEqual(US.headPx, [300, 412.5]);
  assert.equal(US.targetPx, 356.25);
  assert.deepEqual(US.eyeFromBottomPx, [337.5, 412.5]);
  assert.equal(US.eyeTargetFromBottomPx, 375);
  assert.equal(US.background, 'white');
  const uk = faceRule(getLayout('passport-35x45'));
  near(uk.targetPx, (31.5 / 25.4) * 300, 1e-9); // 372.05 px
  near(uk.headPx[0], (29 / 25.4) * 300, 1e-9);
  near(uk.headPx[1], (34 / 25.4) * 300, 1e-9);
  near(uk.eyeFromBottomPx[0], (13.5 / 25.4) * 300, 1e-9); // 70 % from the top of 45 mm
  near(uk.eyeFromBottomPx[1], (27 / 25.4) * 300, 1e-9); // 40 % from the top
  assert.equal(uk.background, 'light');
  assert.equal(faceRule(getLayout('wallet-2x3')), null);
});

test('level face: scale chin->crown to 356.25 px, eye line 375 px up, centred', () => {
  // 2000 x 2000 photo, head 700 px (crown y=500, chin y=1200), eyes at y=800.
  const img = { w: 2000, h: 2000 };
  const m = { eyeL: { x: 900, y: 800 }, eyeR: { x: 1100, y: 800 }, chin: { x: 1000, y: 1200 }, crown: { x: 1000, y: 500 } };
  const r = passportCrop(img, CELL, m, US);
  // s = 356.25 / 700 = 0.508929 cell px per photo px; cover = 0.3 -> scale 1.696429
  near(r.crop.scale, 356.25 / 700 / 0.3, 1e-9, 'scale');
  near(r.crop.rotation, 0, 1e-9, 'rotation');
  near(r.crop.cx, 0.5, 1e-9, 'cx');
  // eye y must be 225: centre is (300 - 225) / s = 147.368 px below the eyes
  near(r.crop.cy, (800 + 75 / (356.25 / 700)) / 2000, 1e-9, 'cy');
  near(r.metrics.headPx, 356.25, 1e-6, 'head');
  near(r.metrics.eyeFromBottomPx, 375, 1e-6, 'eye');
  near(r.metrics.crownY, 225 - 300 * (356.25 / 700), 1e-6, 'crown'); // 72.32
  near(r.metrics.chinY, 225 + 400 * (356.25 / 700), 1e-6, 'chin'); // 428.57
  near(r.metrics.offCentrePx, 0, 1e-6, 'centred');
  assert.deepEqual(r.flags, { offPhoto: false, lowRes: false, headInRange: true, eyeInRange: true });
});

test('tilted face: rotation levels the eyes and head height is measured along the face', () => {
  // Eyes 200 px apart with a 20 px drop: roll = atan(0.1) = 5.7106 deg.
  const roll = Math.atan2(20, 200);
  const d = { x: -Math.sin(roll), y: Math.cos(roll) };
  const M = { x: 1000, y: 810 };
  const at = (k) => ({ x: M.x + k * d.x, y: M.y + k * d.y });
  const m = { eyeL: { x: 900, y: 800 }, eyeR: { x: 1100, y: 820 }, chin: at(400), crown: at(-300) };
  const img = { w: 2000, h: 2000 };
  const r = passportCrop(img, CELL, m, US);
  near(r.crop.rotation, -(roll * 180) / Math.PI, 1e-9, 'rotation'); // -5.7106
  const L = imageToCell(img, CELL, r.crop, m.eyeL);
  const R = imageToCell(img, CELL, r.crop, m.eyeR);
  near(L.y, R.y, 1e-6, 'eyes level');
  near((L.y + R.y) / 2, 225, 1e-6, 'eye line');
  near(r.metrics.headPx, 356.25, 1e-6, 'head');
  near(imageToCell(img, CELL, r.crop, m.chin).x, 300, 1e-6, 'chin on the cell midline');
  assert.equal(r.flags.offPhoto, false);
});

test('a photo too tight around the head is clamped and flagged off-photo', () => {
  // 1000 x 1000 photo, head 700 px from y=50: needs scale 0.848 (< cover) and
  // room above the crown that does not exist.
  const img = { w: 1000, h: 1000 };
  const m = { eyeL: { x: 450, y: 350 }, eyeR: { x: 550, y: 350 }, chin: { x: 500, y: 750 }, crown: { x: 500, y: 50 } };
  const r = passportCrop(img, CELL, m, US);
  assert.equal(r.crop.scale, 1);
  near(r.metrics.headPx, 420, 1e-6, 'head at cover fit = 0.6 * 700');
  assert.equal(r.flags.offPhoto, true);
  assert.equal(r.flags.headInRange, false);
});

test('a small face is flagged low-resolution, and the eye line drops to keep room above the crown', () => {
  // head 200 px -> s = 1.78125 (> 1 cell px per photo px). At the target eye
  // line the crown would be at y = 225 - 1.78125 * 120 = 11.25 < 24 (4 % of
  // the cell), so the eye line moves down 12.75 px to 237.75.
  const img = { w: 1000, h: 1000 };
  const m = { eyeL: { x: 480, y: 500 }, eyeR: { x: 520, y: 500 }, chin: { x: 500, y: 580 }, crown: { x: 500, y: 380 } };
  const r = passportCrop(img, CELL, m, US);
  near(r.metrics.eyeFromBottomPx, 600 - 237.75, 1e-6, 'eye');
  near(r.metrics.crownY, 24, 1e-6, 'crown margin');
  near(r.crop.cy, (500 + (300 - 237.75) / 1.78125) / 1000, 1e-9, 'cy');
  assert.equal(r.flags.lowRes, true);
  assert.equal(r.flags.offPhoto, false);
  assert.equal(r.flags.eyeInRange, true);
});

test('a small sideways clamp is tolerated; a large one is flagged', () => {
  // Same face as the level case on a 1250 px wide photo with the face at
  // x=700: the 1178.9 px wide window must stop at the right edge.
  const m = (x) => ({ eyeL: { x: x - 100, y: 800 }, eyeR: { x: x + 100, y: 800 }, chin: { x, y: 1200 }, crown: { x, y: 500 } });
  const s = 356.25 / 700;
  const small = passportCrop({ w: 1250, h: 2000 }, CELL, m(680), US);
  // window centre pulled from 680 to 1250 - 589.47 = 660.53: 19.47 photo px = 9.9 cell px
  near(small.metrics.offCentrePx, (680 - (1250 - 300 / s)) * s, 1e-6, 'shift');
  assert.equal(small.flags.offPhoto, false);
  const big = passportCrop({ w: 1250, h: 2000 }, CELL, m(800), US);
  near(big.metrics.offCentrePx, (800 - (1250 - 300 / s)) * s, 1e-6, 'shift'); // 71 px > 30
  assert.equal(big.flags.offPhoto, true);
});

test('crown below the chin is rejected', () => {
  const m = { eyeL: { x: 0, y: 0 }, eyeR: { x: 10, y: 0 }, chin: { x: 5, y: 10 }, crown: { x: 5, y: 20 } };
  assert.throws(() => passportCrop({ w: 100, h: 100 }, CELL, m, US));
});

test('estimateCrown puts the crown 2.1 eye-to-chin distances above the chin', () => {
  const c = estimateCrown({ x: 900, y: 800 }, { x: 1100, y: 800 }, { x: 1000, y: 1200 });
  near(c.x, 1000, 1e-9);
  near(c.y, 1200 - 2.1 * 400, 1e-9); // 360
  const f = faceFrame({ x: 1100, y: 800 }, { x: 900, y: 800 }); // order does not matter
  near(f.roll, 0, 1e-12);
});

test('face-safe crop moves the cover fit just enough to include the face', () => {
  // 2000 x 1000 photo in a 600 x 900 cell: cover 0.9, window 666.67 x 1000.
  // Face box x 1500..1700 padded by 20 -> 1480..1720; the window's centre must
  // lie in [1386.67, 1813.33], the closest point to the photo centre is 1386.67.
  const img = { w: 2000, h: 1000 };
  const cell = { w: 600, h: 900 };
  const r = faceSafeCrop(img, cell, [{ x0: 1500, y0: 200, x1: 1700, y1: 400 }]);
  assert.equal(r.fits, true);
  near(r.crop.cx, (1720 - 1000 / 3) / 2000, 1e-9, 'cx');
  near(r.crop.cy, 0.5, 1e-9, 'cy');
  assert.equal(r.crop.scale, 1);
  // A face already inside the centre crop leaves it alone.
  near(faceSafeCrop(img, cell, [{ x0: 900, y0: 200, x1: 1100, y1: 400 }]).crop.cx, 0.5, 1e-9);
  // Faces wider apart than the window cannot all fit: centre on them.
  const far = faceSafeCrop(img, cell, [{ x0: 100, y0: 200, x1: 300, y1: 400 }, { x0: 1700, y0: 200, x1: 1900, y1: 400 }]);
  assert.equal(far.fits, false);
  near(far.crop.cx, 0.5, 1e-9);
  assert.deepEqual(faceSafeCrop(img, cell, []).crop, { cx: 0.5, cy: 0.5, scale: 1, rotation: 0 });
});

test('rotated crops keep the whole rotated cell on the photo', () => {
  const img = { w: 1000, h: 1000 };
  // 45 deg: the 600 px square needs 848.5 px, cover is 0.6 -> scale >= 1.4142
  near(minScaleFor(img, CELL, 45), (600 * Math.SQRT2) / 1000 / 0.6, 1e-9);
  assert.equal(minScaleFor(img, CELL, 0), 1);
  const c = clampCrop(img, CELL, { cx: 0, cy: 0, scale: 1, rotation: 45 });
  near(c.scale, (600 * Math.SQRT2) / 1000 / 0.6, 1e-9);
  // every cell corner maps back inside the image
  const s = 0.6 * c.scale;
  const t = (45 * Math.PI) / 180;
  for (const [x, y] of [[-300, -300], [300, -300], [-300, 300], [300, 300]]) {
    const ix = c.cx * 1000 + (x * Math.cos(t) + y * Math.sin(t)) / s;
    const iy = c.cy * 1000 + (-x * Math.sin(t) + y * Math.cos(t)) / s;
    assert.ok(ix >= -1e-6 && ix <= 1000 + 1e-6 && iy >= -1e-6 && iy <= 1000 + 1e-6, `${ix},${iy}`);
  }
});

test('panning a rotated crop moves the photo with the pointer', () => {
  const img = { w: 2000, h: 2000 };
  const crop = { cx: 0.5, cy: 0.5, scale: 2, rotation: 90 };
  const p = { x: 1000, y: 1000 };
  const before = imageToCell(img, CELL, crop, p);
  const after = imageToCell(img, CELL, panCrop(img, CELL, crop, 30, 0), p);
  near(after.x - before.x, 30, 1e-6, 'dx');
  near(after.y - before.y, 0, 1e-6, 'dy');
});
