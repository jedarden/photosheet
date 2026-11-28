import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoCropWarnings, passportWarnings, THRESHOLDS } from '../../src/face/warnings.js';
import { faceRule } from '../../src/face/crop.js';
import { getLayout } from '../../src/layouts.js';

const US = faceRule(getLayout('passport-us'));
const UK = faceRule(getLayout('passport-35x45'));
const okFlags = { offPhoto: false, lowRes: false, headInRange: true, eyeInRange: true };
const face = (extra = {}) => ({ yaw: 2, blink: { left: 0.1, right: 0.1 }, crownRatio: 1, ...extra });
const analysis = (faces, background = { luma: 240, std: 4, n: 1000 }) => ({ faces, background });
const codes = (ws) => ws.map((w) => w.code);

test('a clean frontal photo on white has no warnings', () => {
  assert.deepEqual(passportWarnings(analysis([face()]), { flags: okFlags }, US), []);
});

test('no face, several faces and unavailable models fall back with one notice', () => {
  assert.deepEqual(codes(passportWarnings(analysis([]), null, US)), ['no-face']);
  assert.deepEqual(codes(passportWarnings(analysis([face(), face()]), null, US)), ['several-faces']);
  assert.deepEqual(codes(passportWarnings(null, null, US)), ['face-unavailable']);
  for (const w of passportWarnings(null, null, US)) assert.ok(w.message.length > 20);
});

test('grey background warns for the US white rule but not for the UK light-grey rule', () => {
  const grey = analysis([face()], { luma: 180, std: 6, n: 1000 });
  assert.deepEqual(codes(passportWarnings(grey, { flags: okFlags }, US)), ['background-grey']);
  assert.deepEqual(codes(passportWarnings(grey, { flags: okFlags }, UK)), []);
  const dark = analysis([face()], { luma: THRESHOLDS.lightLuma - 1, std: 6, n: 1000 });
  assert.deepEqual(codes(passportWarnings(dark, { flags: okFlags }, UK)), ['background-dark']);
  const busy = analysis([face()], { luma: 240, std: THRESHOLDS.unevenStd + 1, n: 1000 });
  assert.deepEqual(codes(passportWarnings(busy, { flags: okFlags }, US)), ['background-uneven']);
});

test('closed eyes, turned head, unclear crown, off-photo and low resolution each warn', () => {
  const all = analysis([face({ blink: { left: 0.9, right: 0.2 }, yaw: -25, crownRatio: 1.5 })]);
  const flags = { ...okFlags, offPhoto: true, lowRes: true };
  assert.deepEqual(codes(passportWarnings(all, { flags }, US)),
    ['eyes-closed', 'head-turned', 'crown-uncertain', 'crop-off-photo', 'low-resolution']);
});

test('auto-crop warns only when the faces do not fit', () => {
  assert.deepEqual(autoCropWarnings(analysis([face()]), true), []);
  assert.deepEqual(codes(autoCropWarnings(analysis([face(), face()]), false)), ['faces-dont-fit']);
  assert.deepEqual(codes(autoCropWarnings(analysis([]), true)), ['no-face']);
});
