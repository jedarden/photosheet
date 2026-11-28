// The released dist/ works on its own: dist/index.html mounts with the default
// assetBase (the module's own directory) and still finds the vendored decoder.
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { download, expectColor, jfifDensity, RED, YELLOW } from './helpers.js';

const HEIC = fileURLToPath(new URL('../fixtures/quadrants.heic', import.meta.url));

test('dist/index.html loads a HEIC with the default assetBase and exports at 300 DPI', async ({ page }, testInfo) => {
  const decoder = [];
  page.on('request', (r) => { if (r.url().includes('heic2any')) decoder.push(new URL(r.url()).pathname); });
  await page.goto('/dist/index.html');
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'empty');
  await page.locator('input[name=photos]').setInputFiles(HEIC);
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
  expect(decoder).toEqual(['/dist/vendor/heic2any/heic2any.min.js']);
  const { bytes, image } = await download(page, testInfo, 'dist');
  expect(jfifDensity(bytes)).toEqual({ units: 1, x: 300, y: 300 });
  expect([image.width, image.height]).toEqual([1200, 1800]);
  expectColor(image, 150, 150, RED, 50, 'dist TL');
  expectColor(image, 450, 450, YELLOW, 50, 'dist BR');
});
