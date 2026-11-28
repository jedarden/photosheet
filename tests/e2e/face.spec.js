// Scenario 6 (v0.2 face-aware crop) on licence-clean portraits
// (tests/fixtures/SOURCES.md). The oracle is the exported JPEG: before
// loading, the test paints small solid-colour marker pairs onto the photo at
// the hand-measured crown, eye-line and chin points (each pair symmetric about
// the point, well away from the face, so the average of a pair's two marker
// centroids in the export is exactly where that point landed). Chin-to-crown
// in the exported 600 x 600 cell must be 356 +- 12 px and the eye line must be
// 337.5-412.5 px above the cell bottom.
import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { FACE_FIXTURES, NO_FACE_FIXTURE, TURNED_FIXTURE } from '../fixtures/faces.js';
import { choose, download, loadFile, openApp } from './helpers.js';

// The first test in a page loads ~15 MB of runtime and models into the
// shared remote browser; allow for a busy bench.
test.describe.configure({ timeout: 120_000 });

const fixturePath = (f) => new URL(`../fixtures/${f}`, import.meta.url);

const MARKERS = {
  crown: { rgb: [255, 0, 255], hit: ([r, g, b]) => r > 170 && b > 170 && g < 100 },
  eye: { rgb: [0, 255, 255], hit: ([r, g, b]) => g > 170 && b > 170 && r < 100 },
  chin: { rgb: [0, 255, 0], hit: ([r, g, b]) => g > 170 && r < 100 && b < 100 },
};

/** Fixture JPEG with marker pairs painted at the hand-measured points. */
async function markedFixture(page, fx, { offset = 0.55 } = {}) {
  const bytes = [...await readFile(fixturePath(fx.file))];
  const head = fx.chin.y - fx.crown.y;
  const eyes = { x: (fx.eyes[0].x + fx.eyes[1].x) / 2, y: (fx.eyes[0].y + fx.eyes[1].y) / 2 };
  const spec = {
    size: Math.max(9, Math.round(head * 0.022)),
    offset: Math.round(head * offset),
    marks: [['crown', fx.crown], ['eye', eyes], ['chin', fx.chin]].map(([k, p]) => ({ rgb: MARKERS[k].rgb, ...p })),
  };
  const out = await page.evaluate(async ({ b, s }) => {
    const bmp = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/jpeg' }));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    for (const m of s.marks) {
      g.fillStyle = `rgb(${m.rgb.join(',')})`;
      for (const dx of [-s.offset, s.offset]) g.fillRect(m.x + dx - s.size / 2, m.y - s.size / 2, s.size, s.size);
    }
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, { b: bytes, s: spec });
  return Buffer.from(out);
}

/**
 * The two marker squares of one colour inside a cell: the two largest
 * 4-connected blobs of matching pixels (clothing or jewellery of a similar
 * colour only adds smaller blobs). Returns their midpoint and separation, or
 * null when fewer than two plausible blobs are found.
 */
function markerPoint(img, cell, hit) {
  const seen = new Uint8Array(cell.w * cell.h);
  const at = (x, y) => {
    const o = ((cell.y + y) * img.width + cell.x + x) * 4;
    return hit([img.data[o], img.data[o + 1], img.data[o + 2]]);
  };
  const blobs = [];
  for (let y = 0; y < cell.h; y += 1) {
    for (let x = 0; x < cell.w; x += 1) {
      if (seen[y * cell.w + x] || !at(x, y)) continue;
      const stack = [[x, y]];
      seen[y * cell.w + x] = 1;
      let n = 0; let sx = 0; let sy = 0;
      while (stack.length) {
        const [a, b] = stack.pop();
        n += 1; sx += a; sy += b;
        for (const [c, d] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) {
          if (c >= 0 && d >= 0 && c < cell.w && d < cell.h && !seen[d * cell.w + c] && at(c, d)) {
            seen[d * cell.w + c] = 1;
            stack.push([c, d]);
          }
        }
      }
      blobs.push({ n, x: sx / n, y: sy / n });
    }
  }
  blobs.sort((p, q) => q.n - p.n);
  const [p, q] = blobs;
  if (!q || q.n < 6 || q.n < 0.6 * p.n) return null;
  return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, sep: Math.hypot(p.x - q.x, p.y - q.y) };
}

async function waitForFaces(page) {
  await expect(page.locator('.photosheet')).toHaveAttribute('data-face', 'done', { timeout: 60_000 });
}

const warningCodes = (page) => page.locator('.ps-warnings li[data-code]').evaluateAll((els) => els.map((e) => e.dataset.code));

// The passport tests share one page so the face runtime and models are
// loaded into the remote browser once, not once per test.
test.describe.serial('passport face crop', () => {
  let page;
  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: `http://127.0.0.1:${process.env.PHOTOSHEET_PORT || 4173}`,
      acceptDownloads: true,
    });
    page = await context.newPage();
    await openApp(page, '', { faces: true });
  });
  test.afterAll(async () => {
    await page.context().close();
  });

  for (const fx of FACE_FIXTURES) {
    test(`scenario 6: ${fx.file} on passport-us puts chin-to-crown at 356±12 px and the eyes in the band`, async ({}, testInfo) => {
          await choose(page, { layout: 'passport-us', sheet: '4x6', orientation: 'portrait', cutLines: false, guides: true });
      const buffer = await markedFixture(page, fx);
      await loadFile(page, { name: fx.file, mimeType: 'image/jpeg', buffer });
      await waitForFaces(page);
      expect((await warningCodes(page)).sort()).toEqual([...fx.passportWarnings].sort());
      for (const code of fx.passportWarnings) {
        await expect(page.locator(`.ps-warnings li[data-code="${code}"]`)).toBeVisible();
      }

      const { image } = await download(page, testInfo, fx.file.replace(/\W/g, '-'));
      expect([image.width, image.height]).toEqual([1200, 1800]);
      const cell = { x: 0, y: 0, w: 600, h: 600 };
      const crown = markerPoint(image, cell, MARKERS.crown.hit);
      const eye = markerPoint(image, cell, MARKERS.eye.hit);
      const chin = markerPoint(image, cell, MARKERS.chin.hit);
      expect(crown, 'crown markers in the cell').not.toBeNull();
      expect(eye, 'eye markers in the cell').not.toBeNull();
      expect(chin, 'chin markers in the cell').not.toBeNull();
      // all three pairs were painted the same distance apart: a mismatch means
      // a blob was misidentified
      expect(Math.abs(eye.sep / crown.sep - 1)).toBeLessThan(0.06);
      expect(Math.abs(chin.sep / crown.sep - 1)).toBeLessThan(0.06);
      const headPx = Math.hypot(chin.x - crown.x, chin.y - crown.y);
      const eyeFromBottom = cell.h - eye.y;
      testInfo.annotations.push({ type: 'measured', description: `${fx.file}: chin-to-crown ${headPx.toFixed(1)} px, eye line ${eyeFromBottom.toFixed(1)} px above the bottom` });
      console.log(`[face] ${fx.file}: chin-to-crown ${headPx.toFixed(1)} px (target 356.25), eye line ${eyeFromBottom.toFixed(1)} px above the bottom (337.5-412.5)`);
      expect(Math.abs(headPx - 356.25)).toBeLessThanOrEqual(12);
      expect(eyeFromBottom).toBeGreaterThanOrEqual(337.5);
      expect(eyeFromBottom).toBeLessThanOrEqual(412.5);
      // every copy on the sheet is the same crop
      const last = markerPoint(image, { x: 600, y: 1200, w: 600, h: 600 }, MARKERS.chin.hit);
      expect(Math.abs(last.y - chin.y)).toBeLessThan(1.5);

      // Guides: preview-only lines at the detected crown and chin, plus the eye band.
      await expect(page.locator('.ps-guide-eyeband')).toHaveCount(6);
      await expect(page.locator('.ps-guide-crown')).toHaveCount(6);
      const guideCrown = Number(await page.locator('.ps-guide-crown').first().getAttribute('data-y'));
      expect(Math.abs(guideCrown - crown.y)).toBeLessThan(25);
      await choose(page, { guides: false });
      await expect(page.locator('.ps-guide')).toHaveCount(0);
    });
  }

  test('scenario 6: a turned head on a curtain warns (turned, grey background, too tight to place)', async () => {
      await choose(page, { layout: 'passport-us' });
    const buffer = await readFile(fixturePath(TURNED_FIXTURE.file));
    await loadFile(page, { name: TURNED_FIXTURE.file, mimeType: 'image/jpeg', buffer });
    await waitForFaces(page);
    expect((await warningCodes(page)).sort()).toEqual([...TURNED_FIXTURE.passportWarnings].sort());
    await expect(page.locator('.ps-warnings')).toContainText('Face the camera directly');
  });

  test('passport-35x45 places the head at 31.5 mm (372 px) with the eyes 40-70 % from the top', async ({}, testInfo) => {
      await choose(page, { layout: 'passport-35x45', sheet: '4x6', orientation: 'portrait', cutLines: false });
    const fx = FACE_FIXTURES[0];
    // 35 mm is only 1.11 head heights wide: keep the markers well inside the cell
    await loadFile(page, { name: fx.file, mimeType: 'image/jpeg', buffer: await markedFixture(page, fx, { offset: 0.4 }) });
    await waitForFaces(page);
    expect(await warningCodes(page)).toEqual([]);
    const { image } = await download(page, testInfo, '35x45');
    const cell = await page.evaluate(() => {
      const c = document.querySelector('.ps-cell');
      const s = document.querySelector('.photosheet');
      return { cells: Number(s.dataset.cells), left: parseFloat(c.style.left), top: parseFloat(c.style.top) };
    });
    // 413 x 531 px cells, packed 2 x 3 on 4 x 6 in: the first is at (187, 103)
    expect(cell.cells).toBe(6);
    const box = { x: Math.round((cell.left / 100) * 1200), y: Math.round((cell.top / 100) * 1800), w: 413, h: 531 };
    const crown = markerPoint(image, box, MARKERS.crown.hit);
    const eye = markerPoint(image, box, MARKERS.eye.hit);
    const chin = markerPoint(image, box, MARKERS.chin.hit);
    const headPx = Math.hypot(chin.x - crown.x, chin.y - crown.y);
    console.log(`[face] 35x45 ${fx.file}: chin-to-crown ${headPx.toFixed(1)} px (target 372.0), eyes ${((eye.y / box.h) * 100).toFixed(1)} % from the top`);
    expect(Math.abs(headPx - (31.5 / 25.4) * 300)).toBeLessThanOrEqual(12);
    expect(eye.y / box.h).toBeGreaterThanOrEqual(0.4);
    expect(eye.y / box.h).toBeLessThanOrEqual(0.7);
  });

  test('scenario 6: no face falls back to a centre crop with a notice, and pan/zoom still works', async ({}, testInfo) => {
      await choose(page, { layout: 'passport-us', cutLines: false });
    const buffer = await readFile(fixturePath(NO_FACE_FIXTURE.file));
    await loadFile(page, { name: NO_FACE_FIXTURE.file, mimeType: 'image/jpeg', buffer });
    await waitForFaces(page);
    expect(await warningCodes(page)).toEqual(['no-face']);
    await expect(page.locator('.ps-warnings')).toContainText('No face found');
    await expect(page.locator('.ps-guide-crown')).toHaveCount(0);
    const before = (await download(page, testInfo, 'noface-before')).image;
    const cell = page.locator('.ps-cell').first();
    await cell.focus();
    await page.keyboard.press('+');
    await page.keyboard.press('ArrowLeft');
    const after = (await download(page, testInfo, 'noface-after')).image;
    let diff = 0;
    for (let i = 0; i < 600 * 4 * 600; i += 4 * 97) diff += Math.abs(before.data[i] - after.data[i]);
    expect(diff).toBeGreaterThan(0);
  });

  test('several faces fall back to a centre crop with a notice', async () => {
      await choose(page, { layout: 'passport-us' });
    const fx = FACE_FIXTURES[0];
    const bytes = [...await readFile(fixturePath(fx.file))];
    // Two copies of a licence-clean portrait side by side.
    const pair = Buffer.from(await page.evaluate(async (b) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/jpeg' }));
      const c = new OffscreenCanvas(bmp.width * 2, bmp.height);
      const g = c.getContext('2d');
      g.drawImage(bmp, 0, 0);
      g.drawImage(bmp, bmp.width, 0);
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
      return [...new Uint8Array(await blob.arrayBuffer())];
    }, bytes));
    await loadFile(page, { name: 'pair.jpg', mimeType: 'image/jpeg', buffer: pair });
    await waitForFaces(page);
    expect(await warningCodes(page)).toEqual(['several-faces']);
  });

  test('auto-crop keeps an off-centre face inside a wallet cell instead of centre-cropping', async ({}, testInfo) => {
    await choose(page, { layout: 'wallet-2x3', sheet: '4x6', cutLines: false });
    const fx = FACE_FIXTURES[0];
    // markers close to the face: auto-crop keeps the face (plus a margin) in
    // the cell, not the whole marker spread used for the passport checks
    const marked = [...await markedFixture(page, fx, { offset: 0.3 })];
    // The portrait on the left of a canvas three times as wide: a centre crop
    // of a 2 x 3 in cell shows only the empty middle.
    const wide = Buffer.from(await page.evaluate(async (b) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(b)], { type: 'image/jpeg' }));
      const c = new OffscreenCanvas(bmp.width * 3, bmp.height);
      const g = c.getContext('2d');
      g.fillStyle = '#7a8a99';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
      return [...new Uint8Array(await blob.arrayBuffer())];
    }, marked));
    await loadFile(page, { name: 'wide.jpg', mimeType: 'image/jpeg', buffer: wide });
    await expect(page.locator('.photosheet')).toHaveAttribute('data-face', 'off');
    const cell = { x: 0, y: 0, w: 600, h: 900 };
    const centre = (await download(page, testInfo, 'wallet-centre')).image;
    expect(markerPoint(centre, cell, MARKERS.chin.hit)).toBeNull();

    await choose(page, { autoCrop: true });
    await waitForFaces(page);
    expect(await warningCodes(page)).toEqual([]);
    const auto = (await download(page, testInfo, 'wallet-auto')).image;
    for (const k of ['crown', 'eye', 'chin']) {
      expect(markerPoint(auto, cell, MARKERS[k].hit), `${k} markers inside the auto-cropped cell`).not.toBeNull();
    }
    await choose(page, { autoCrop: false });
  });
});

test('face models load only when needed, only from the page origin', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL).origin;
  const seen = [];
  context.on('request', (r) => seen.push(r.url()));
  await openApp(page, '', { faces: true });
  await choose(page, { layout: 'wallet-2x3' });
  const fx = FACE_FIXTURES[0];
  await loadFile(page, { name: fx.file, mimeType: 'image/jpeg', buffer: await readFile(fixturePath(fx.file)) });
  await page.waitForLoadState('networkidle');
  expect(seen.filter((u) => u.includes('/vendor/mediapipe/') || u.includes('/models/'))).toEqual([]);

  await choose(page, { layout: 'passport-us' });
  await waitForFaces(page);
  await page.waitForLoadState('networkidle');
  for (const p of ['/vendor/mediapipe/vision_bundle.mjs', '/vendor/mediapipe/wasm/vision_wasm_internal.wasm',
    '/models/face_landmarker.task', '/models/selfie_segmenter.tflite']) {
    expect(seen.some((u) => u.startsWith(origin + p)), p).toBe(true);
  }
  const foreign = seen.filter((u) => !u.startsWith('blob:') && !u.startsWith('data:') && new URL(u).origin !== origin);
  expect(foreign).toEqual([]);
});
