// No requests leave the page's origin (the ?feedback=1 toolbar is the one
// documented exception and is tested separately), the feedback toolbar mounts
// when asked for, and the layout fits a phone screen.
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { choose, download, loadFile, makeJpeg, openApp } from './helpers.js';

const HEIC = fileURLToPath(new URL('../fixtures/quadrants.heic', import.meta.url));

test('the app makes no request to any origin other than its own', async ({ page, context, baseURL }, testInfo) => {
  const origin = new URL(baseURL).origin;
  const seen = [];
  context.on('request', (r) => seen.push(r.url()));
  await page.addInitScript(() => { window.print = () => {}; });

  await openApp(page, '', { faces: true });
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  for (const layout of ['wallet-2x3', 'strip-2x6', 'grid', 'border', 'passport-35x45']) {
    await choose(page, { layout });
  }
  await choose(page, { sheet: 'letter', layout: 'passport-us' });
  await download(page, testInfo, 'privacy');
  await page.getByRole('button', { name: 'Print' }).click();
  await loadFile(page, HEIC); // pulls in the vendored decoder and its worker
  await download(page, testInfo, 'privacy-heic');
  await page.waitForLoadState('networkidle');

  const foreign = seen.filter((u) => !u.startsWith('blob:') && !u.startsWith('data:') && new URL(u).origin !== origin);
  expect(foreign).toEqual([]);
  expect(seen.some((u) => u.includes('/vendor/heic2any/'))).toBe(true);
  // the passport layout ran the on-device face runtime, also same-origin
  await expect(page.locator('.photosheet')).toHaveAttribute('data-face', 'done', { timeout: 60_000 });
  expect(seen.some((u) => u.includes('/vendor/mediapipe/wasm/'))).toBe(true);
  expect(seen.some((u) => u.includes('/models/face_landmarker.task'))).toBe(true);
  expect(await page.locator('#agentation-root').count()).toBe(0);
});

test('?feedback=1 mounts the Agentation toolbar', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/index.html?feedback=1');
  await expect(page.locator('#agentation-root')).toHaveCount(1, { timeout: 30_000 });
  // React actually rendered the toolbar (Agentation portals it to <body>);
  // without a working import map the module would fail and nothing renders.
  await expect(page.locator('[data-agentation-portal] agentation-toolbar')).toHaveCount(1, { timeout: 30_000 });
  expect(errors).toEqual([]);
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'empty');
});

test('fits a phone screen without horizontal scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openApp(page);
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  await choose(page, { sheet: 'letter' });
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    clientW: document.documentElement.clientWidth,
    sheetW: document.querySelector('.ps-sheet').getBoundingClientRect().width,
  }));
  expect(m.scrollW).toBeLessThanOrEqual(m.clientW);
  expect(m.sheetW).toBeLessThanOrEqual(m.clientW);
  await expect(page.getByRole('button', { name: 'Download JPEG' })).toBeEnabled();
});
