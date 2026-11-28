// The released dist/ works on its own: dist/index.html mounts with the default
// assetBase (the module's own directory) and still finds the vendored decoder
// and the face runtime and models.
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { download, expectColor, jfifDensity, RED, YELLOW } from './helpers.js';

const HEIC = fileURLToPath(new URL('../fixtures/quadrants.heic', import.meta.url));

test.describe.configure({ timeout: 120_000 });

test('dist/index.html loads a HEIC with the default assetBase and exports at 300 DPI', async ({ page }, testInfo) => {
  const decoder = [];
  const face = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (r.url().includes('heic2any')) decoder.push(path);
    if (/\/(mediapipe|models)\//.test(path)) face.push(path);
  });
  await page.goto('/dist/index.html');
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'empty');
  await page.locator('input[name=photos]').setInputFiles(HEIC);
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  expect(decoder).toEqual(['/dist/vendor/heic2any/heic2any.min.js']);
  // the default passport layout ran face detection from dist/ (no face here)
  await expect(page.locator('.photosheet')).toHaveAttribute('data-face', 'done', { timeout: 90_000 });
  await expect(page.locator('.ps-warnings li[data-code="no-face"]')).toBeVisible();
  for (const p of ['/dist/vendor/mediapipe/vision_bundle.mjs', '/dist/vendor/mediapipe/wasm/vision_wasm_internal.wasm',
    '/dist/models/face_landmarker.task', '/dist/models/selfie_segmenter.tflite']) {
    expect(face, p).toContain(p);
  }
  const { bytes, image } = await download(page, testInfo, 'dist');
  expect(jfifDensity(bytes)).toEqual({ units: 1, x: 300, y: 300 });
  expect([image.width, image.height]).toEqual([1200, 1800]);
  expectColor(image, 150, 150, RED, 50, 'dist TL');
  expectColor(image, 450, 450, YELLOW, 50, 'dist BR');
});
