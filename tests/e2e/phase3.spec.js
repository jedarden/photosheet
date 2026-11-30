// Phase 3 export tests use decoded JPEGs as the oracle, including every page
// of a contact sheet and every physical tile of a poster mosaic.
import { readFile } from 'node:fs/promises';
import jpeg from 'jpeg-js';
import { test, expect } from '@playwright/test';
import {
  BLACK, BLUE, GREEN, RED, YELLOW,
  choose, download, expectColor, jfifDensity, loadFile, luma, makeJpeg, openApp, sample,
} from './helpers.js';

const PASTELS = [
  [250, 160, 160], [160, 240, 160], [160, 190, 250],
  [250, 235, 150], [230, 170, 240],
];

async function solidFiles(page, colors) {
  const arrays = await page.evaluate(async (list) => {
    const files = [];
    for (const rgb of list) {
      const canvas = new OffscreenCanvas(160, 160);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = `rgb(${rgb.join(',')})`;
      ctx.fillRect(0, 0, 160, 160);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
      files.push([...new Uint8Array(await blob.arrayBuffer())]);
    }
    return files;
  }, colors);
  return arrays.map((bytes, i) => ({
    name: `photo-${i + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(bytes),
  }));
}

async function downloadAll(page, testInfo, count, label) {
  const downloads = [];
  const onDownload = (item) => downloads.push(item);
  page.on('download', onDownload);
  try {
    await page.getByRole('button', { name: 'Download all JPEGs' }).click();
    await expect.poll(() => downloads.length, { timeout: 20_000 }).toBe(count);
  } finally {
    page.off('download', onDownload);
  }
  return Promise.all(downloads.map(async (item, i) => {
    const path = testInfo.outputPath(`${label}-${i + 1}-${item.suggestedFilename()}`);
    await item.saveAs(path);
    const bytes = await readFile(path);
    return {
      name: item.suggestedFilename(), bytes,
      image: jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true }),
    };
  }));
}

function expectNumberedFiles(files, layout) {
  expect(new Set(files.map((f) => f.name)).size).toBe(files.length);
  files.forEach((f, i) => {
    expect(f.name).toContain(layout);
    expect(f.name).toMatch(new RegExp(`-0?${i + 1}\\.jpg$`));
    expect([f.image.width, f.image.height]).toEqual([1200, 1800]);
    expect(jfifDensity(f.bytes)).toEqual({ units: 1, x: 300, y: 300 });
  });
}

function darkPixelsInBottom(img, x0, y0, w, h) {
  let n = 0;
  for (let y = y0 + Math.floor(h * 0.75); y < y0 + h - 5; y += 2) {
    for (let x = x0 + 10; x < x0 + w - 10; x += 2) {
      if (luma(sample(img, x, y, 0)) < 110) n += 1;
    }
  }
  return n;
}

test('photocard exports 55x85 mm copies at 300 DPI', async ({ page }, testInfo) => {
  await openApp(page);
  await choose(page, { layout: 'photocard-55x85', sheet: '4x6', orientation: 'landscape', cutLines: false });
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 550, h: 850, marker: 50 });
  await loadFile(page, { name: 'card.jpg', mimeType: 'image/jpeg', buffer });
  const { bytes, image } = await download(page, testInfo, 'photocard');
  expect([image.width, image.height]).toEqual([1800, 1200]);
  expect(jfifDensity(bytes)).toEqual({ units: 1, x: 300, y: 300 });
  for (const x of [250, 900]) {
    expectColor(image, x + 160, 98 + 250, RED, 45, 'photocard upper left');
    expectColor(image, x + 490, 98 + 750, YELLOW, 45, 'photocard lower right');
    expectColor(image, x + 325, 98 + 502, BLACK, 45, 'photocard centre');
  }
  expectColor(image, 100, 600, [255, 255, 255], 15, 'white margin');
});

test('contact pages use each photo once, optional captions, and numbered JPEG downloads', async ({ page }, testInfo) => {
  await openApp(page);
  await choose(page, { layout: 'contact', sheet: '4x6', orientation: 'portrait', cutLines: false });
  await page.getByLabel('Contact rows').fill('2');
  await page.getByLabel('Contact rows').press('Tab');
  await page.getByLabel('Contact columns').fill('2');
  await page.getByLabel('Contact columns').press('Tab');
  await page.getByLabel('Captions').setChecked(true);
  await loadFile(page, await solidFiles(page, PASTELS));
  const pageSelect = page.getByLabel('Page');
  await expect(pageSelect.locator('option')).toHaveCount(2);

  const withCaptions = await downloadAll(page, testInfo, 2, 'contact-captions-on');
  expectNumberedFiles(withCaptions, 'contact');
  const [first, second] = withCaptions;
  expect([first.image.width, first.image.height]).toEqual([1200, 1800]);
  expect(jfifDensity(first.bytes)).toEqual({ units: 1, x: 300, y: 300 });
  const centers = [[300, 450], [900, 450], [300, 1350], [900, 1350]];
  centers.forEach(([x, y], i) => expectColor(first.image, x, y, PASTELS[i], 35, `photo ${i + 1}`));
  expect(darkPixelsInBottom(first.image, 0, 0, 600, 900)).toBeGreaterThan(10);
  expectColor(second.image, 300, 450, PASTELS[4], 35, 'fifth photo on page 2');
  for (const [x, y] of centers.slice(1)) {
    expectColor(second.image, x, y, [255, 255, 255], 15, 'unused contact cell');
  }

  await page.getByLabel('Captions').setChecked(false);
  const without = await download(page, testInfo, 'contact-captions-off');
  expect(darkPixelsInBottom(without.image, 0, 0, 600, 900)).toBe(0);
  await pageSelect.selectOption({ index: 1 });
  const selected = await download(page, testInfo, 'contact-selected-page-2');
  expect(selected.name).toMatch(/contact.*-02\.jpg$/);
  expect(jfifDensity(selected.bytes)).toEqual({ units: 1, x: 300, y: 300 });
  expectColor(selected.image, 300, 450, PASTELS[4], 35, 'selected page 2 JPEG');
  const preview = await page.locator('.ps-canvas').evaluate((canvas) => {
    const rgb = canvas.getContext('2d').getImageData(300, 450, 1, 1).data;
    return [...rgb].slice(0, 3);
  });
  expect(preview.every((channel, i) => Math.abs(channel - PASTELS[4][i]) < 35)).toBe(true);
  const all = await downloadAll(page, testInfo, 2, 'contact-all');
  expectNumberedFiles(all, 'contact');
  expectColor(all[0].image, 300, 450, PASTELS[0], 35, 'first downloaded page');
  expectColor(all[1].image, 300, 450, PASTELS[4], 35, 'second downloaded page');
});

test('poster mosaic downloads row-major continuous 4x6 tiles at 300 DPI', async ({ page }, testInfo) => {
  await openApp(page);
  await choose(page, { layout: 'poster-mosaic', cutLines: false });
  await page.getByLabel('Poster rows').fill('2');
  await page.getByLabel('Poster rows').press('Tab');
  await page.getByLabel('Poster columns').fill('2');
  await page.getByLabel('Poster columns').press('Tab');
  // The source and the 2x2 poster share a 2:3 aspect. Its black centre marker
  // crosses all four tile corners at the seam.
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1200, marker: 80 });
  await loadFile(page, { name: 'poster.jpg', mimeType: 'image/jpeg', buffer });
  const all = await downloadAll(page, testInfo, 4, 'mosaic-all');
  expectNumberedFiles(all, 'poster-mosaic');
  [RED, GREEN, BLUE, YELLOW].forEach((color, i) => {
    expectColor(all[i].image, 600, 900, color, 45, `tile ${i + 1} centre`);
  });
  [[1180, 1780], [20, 1780], [1180, 20], [20, 20]].forEach(([x, y], i) => {
    expectColor(all[i].image, x, y, BLACK, 45, `tile ${i + 1} shared seam`);
  });
  await page.getByLabel('Page').selectOption({ index: 2 });
  const selected = await download(page, testInfo, 'mosaic-selected-tile-3');
  expect(selected.name).toMatch(/poster-mosaic.*-03\.jpg$/);
  expect(jfifDensity(selected.bytes)).toEqual({ units: 1, x: 300, y: 300 });
  expectColor(selected.image, 600, 900, BLUE, 45, 'selected third tile');
});
