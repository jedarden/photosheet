// Scenario 3: HEIC decodes through the lazily loaded vendored decoder, and a
// JPEG with EXIF orientation 6 is shown upright.
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import {
  BLACK, BLUE, GREEN, RED, YELLOW,
  choose, download, expectColor, loadFile, makeJpeg, openApp, withExifOrientation,
} from './helpers.js';

const HEIC = fileURLToPath(new URL('../fixtures/quadrants.heic', import.meta.url));
const isDecoder = (url) => url.includes('/vendor/heic2any/');

test('EXIF orientation 6 JPEG renders upright', async ({ page }, testInfo) => {
  await openApp(page);
  // Stored pixels are 1000x800 landscape: left half red, right half blue.
  // Orientation 6 means "rotate 90° clockwise to display", so upright the
  // photo is 800x1000 with red on top and blue below.
  const stored = await makeJpeg(page, { kind: 'halves', w: 1000, h: 800 });
  const buffer = withExifOrientation(stored, 6);
  expect(buffer.includes(Buffer.from('Exif\0\0', 'binary'))).toBe(true);
  await choose(page, { layout: 'passport-us', sheet: '4x6', cutLines: false });
  await loadFile(page, { name: 'phone-rotated.jpg', mimeType: 'image/jpeg', buffer });
  await expect(page.locator('.ps-status')).toContainText('800 × 1000 px');

  const { image } = await download(page, testInfo, 'exif6');
  // upright: top half red, bottom half blue (unrotated would be left red / right blue)
  expectColor(image, 150, 150, RED, 40, 'top-left');
  expectColor(image, 450, 150, RED, 40, 'top-right');
  expectColor(image, 150, 450, BLUE, 40, 'bottom-left');
  expectColor(image, 450, 450, BLUE, 40, 'bottom-right');
});

test('HEIC decodes via the lazily loaded vendored heic2any and lays out like a JPEG', async ({ page }, testInfo) => {
  const decoderRequests = [];
  page.on('request', (r) => { if (isDecoder(r.url())) decoderRequests.push(r.url()); });
  await openApp(page);
  await choose(page, { layout: 'passport-us', sheet: '4x6', cutLines: false });
  expect(decoderRequests, 'decoder must not load before a HEIC is chosen').toEqual([]);

  await loadFile(page, HEIC);
  await expect(page.locator('.ps-status')).toContainText('320 × 400 px');
  expect(decoderRequests.length).toBe(1);
  expect(new URL(decoderRequests[0]).pathname).toBe('/vendor/heic2any/heic2any.min.js');

  const { image } = await download(page, testInfo, 'heic');
  expect([image.width, image.height]).toEqual([1200, 1800]);
  // 320x400 fixture in a 600x600 cell: scale 1.875, 40 px cropped top/bottom
  for (const [x0, y0] of [[0, 0], [600, 1200]]) {
    expectColor(image, x0 + 150, y0 + 150, RED, 50, 'heic TL');
    expectColor(image, x0 + 450, y0 + 150, GREEN, 50, 'heic TR');
    expectColor(image, x0 + 150, y0 + 450, BLUE, 50, 'heic BL');
    expectColor(image, x0 + 450, y0 + 450, YELLOW, 50, 'heic BR');
    expectColor(image, x0 + 300, y0 + 300, BLACK, 50, 'heic marker');
  }
});

test('a JPEG never loads the HEIC decoder', async ({ page }) => {
  const decoderRequests = [];
  page.on('request', (r) => { if (isDecoder(r.url())) decoderRequests.push(r.url()); });
  await openApp(page);
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 400, h: 500, marker: 40 });
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  expect(decoderRequests).toEqual([]);
});

test('an unreadable file shows an error and keeps the app usable', async ({ page }) => {
  await openApp(page);
  await page.locator('input[name=photos]').setInputFiles({
    name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image'),
  });
  await expect(page.locator('.ps-status')).toContainText('Could not read notes.txt');
  await expect(page.locator('.ps-status')).toHaveClass(/ps-error/);
  await expect(page.getByRole('button', { name: 'Download JPEG' })).toBeDisabled();
});
