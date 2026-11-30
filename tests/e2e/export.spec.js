// Scenarios 1 and 2, plus every sheet: the downloaded JPEG is the oracle.
import { test, expect } from '@playwright/test';
import {
  BLACK, BLUE, CYAN, GREEN, RED, YELLOW,
  choose, download, expectColor, jfifDensity, loadFile, luma, makeJpeg, openApp, sample,
} from './helpers.js';

// 4:5 test image. In a 600x900 wallet cell the cover fit scales by 0.9 and
// crops 66.7 px off each side, so the 40 px magenta edge stripes must vanish
// and the cyan bars at image x=100 and x=700 land at cell x=30 and x=570.
const IMAGE_4x5 = { kind: 'quadrants', w: 800, h: 1000, marker: 80, bars: [100, 700], edge: 40 };

test('scenario 1: wallet-2x3 on 4x6 portrait is 1200x1800 @300 DPI, four centre-cropped 600x900 cells', async ({ page }, testInfo) => {
  await openApp(page);
  const buffer = await makeJpeg(page, IMAGE_4x5);
  await choose(page, { layout: 'wallet-2x3', sheet: '4x6', orientation: 'portrait' });
  await loadFile(page, { name: 'quadrants-4x5.jpg', mimeType: 'image/jpeg', buffer });

  const { bytes, name, image } = await download(page, testInfo, 's1');
  expect(name).toBe('photosheet-wallet-2x3-4x6-portrait.jpg');
  expect([image.width, image.height]).toEqual([1200, 1800]);
  expect(jfifDensity(bytes)).toEqual({ units: 1, x: 300, y: 300 });
  expect([...bytes.subarray(13, 18)]).toEqual([0x01, 0x01, 0x2c, 0x01, 0x2c]);

  for (const [x0, y0] of [[0, 0], [600, 0], [0, 900], [600, 900]]) {
    const at = `cell@${x0},${y0}`;
    expectColor(image, x0 + 150, y0 + 225, RED, 40, at);
    expectColor(image, x0 + 450, y0 + 225, GREEN, 40, at);
    expectColor(image, x0 + 150, y0 + 675, BLUE, 40, at);
    expectColor(image, x0 + 450, y0 + 675, YELLOW, 40, at);
    expectColor(image, x0 + 300, y0 + 450, BLACK, 40, at);
    // centre crop: bars at cell x=30 and 570, edge stripes cropped away
    expectColor(image, x0 + 30, y0 + 225, CYAN, 50, at);
    expectColor(image, x0 + 570, y0 + 675, CYAN, 50, at);
    expectColor(image, x0 + 12, y0 + 225, RED, 40, at);
    expectColor(image, x0 + 588, y0 + 675, YELLOW, 40, at);
  }
});

test('scenario 2: passport-us on 4x6 is six 600x600 cells, 2 across x 3 down, with 1 px #bbb cut lines', async ({ page }, testInfo) => {
  await openApp(page);
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  await choose(page, { layout: 'passport-us', sheet: '4x6', orientation: 'portrait', cutLines: true });
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  await expect(page.locator('.photosheet')).toHaveAttribute('data-cells', '6');

  const on = (await download(page, testInfo, 's2-on')).image;
  expect([on.width, on.height]).toEqual([1200, 1800]);
  // square cell on a 4:5 photo: scale 0.75, 100 px cropped top and bottom
  for (const r of [0, 1, 2]) {
    for (const c of [0, 1]) {
      const x0 = c * 600;
      const y0 = r * 600;
      const at = `cell r${r} c${c}`;
      expectColor(on, x0 + 150, y0 + 150, RED, 40, at);
      expectColor(on, x0 + 450, y0 + 150, GREEN, 40, at);
      expectColor(on, x0 + 150, y0 + 450, BLUE, 40, at);
      expectColor(on, x0 + 450, y0 + 450, YELLOW, 40, at);
      expectColor(on, x0 + 300, y0 + 300, BLACK, 40, at);
    }
  }
  // Cut lines: luma of #bbb is 187. Interior column x=600 and rows y=600/1200
  // are line pixels; their neighbours two pixels away are photo content.
  const lineY = (x, y) => luma(sample(on, x, y, 0));
  for (const y of [150, 450, 750, 1050, 1350, 1650]) {
    expect(Math.abs(lineY(600, y) - 187), `x=600,y=${y}`).toBeLessThan(25);
    expect(Math.abs(lineY(602, y) - 187), `x=602,y=${y}`).toBeGreaterThan(40);
  }
  for (const y of [600, 1200]) {
    for (const x of [150, 1050]) {
      expect(Math.abs(lineY(x, y) - 187), `x=${x},y=${y}`).toBeLessThan(25);
      expect(Math.abs(lineY(x, y + 2) - 187)).toBeGreaterThan(40);
    }
  }

  await choose(page, { cutLines: false });
  const off = (await download(page, testInfo, 's2-off')).image;
  for (const y of [150, 450, 1350]) {
    expect(Math.abs(lineY(600, y) - luma(sample(off, 600, y, 0)))).toBeGreaterThan(40);
    expect(Math.abs(luma(sample(off, 600, y, 0)) - luma(sample(off, 602, y, 0)))).toBeLessThan(25);
  }
});

const SHEET_CASES = [
  // sheet, orientation, layout, [w, h], expected cell count, first cell [x, y, w, h]
  ['5x7', 'landscape', 'passport-35x45', [2100, 1500], 10, [17, 219, 413, 531]],
  ['letter', 'portrait', 'passport-us', [2550, 3300], 20, [75, 150, 600, 600]],
  ['a4', 'portrait', 'wallet-2.5x3.5', [2480, 3508], 9, [115, 179, 750, 1050]],
  ['4x6', 'portrait', 'strip-2x6', [1200, 1800], 8, [30, 30, 540, 420]],
];

for (const [sheet, orientation, layout, size, count, cell] of SHEET_CASES) {
  test(`${layout} on ${sheet} ${orientation}: ${size.join('x')} @300 DPI, ${count} cells`, async ({ page }, testInfo) => {
    await openApp(page);
    const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
    await choose(page, { sheet, orientation, layout, cutLines: false });
    await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
    await expect(page.locator('.photosheet')).toHaveAttribute('data-cells', String(count));
    const { bytes, image } = await download(page, testInfo, `${sheet}-${layout}`);
    expect([image.width, image.height]).toEqual(size);
    expect(jfifDensity(bytes)).toEqual({ units: 1, x: 300, y: 300 });
    const [x, y, w, h] = cell;
    // white margin just outside the first cell (if any), photo quadrants inside it
    if (x > 4) expectColor(image, x - 4, y + Math.round(h / 2), [255, 255, 255], 12, 'margin');
    expectColor(image, x + Math.round(w / 2), y + Math.round(h / 2), BLACK, 50, 'centre');
    expectColor(image, x + Math.round(w * 0.1), y + Math.round(h * 0.1), RED, 45, 'top-left');
    expectColor(image, x + Math.round(w * 0.9), y + Math.round(h * 0.9), YELLOW, 45, 'bottom-right');
  });
}

test('grid layout uses the chosen rows and columns', async ({ page }, testInfo) => {
  await openApp(page);
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  await choose(page, { layout: 'grid', sheet: '4x6', cutLines: false });
  await page.getByLabel('Rows', { exact: true }).fill('3');
  await page.getByLabel('Rows', { exact: true }).press('Tab');
  await page.getByLabel('Columns', { exact: true }).fill('2');
  await page.getByLabel('Columns', { exact: true }).press('Tab');
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  await expect(page.locator('.photosheet')).toHaveAttribute('data-cells', '6');
  const { image } = await download(page, testInfo, 'grid');
  for (const [x0, y0] of [[0, 0], [600, 600], [600, 1200]]) {
    expectColor(image, x0 + 300, y0 + 300, BLACK, 40, `grid ${x0},${y0}`);
  }
});

test('a layout that does not fit says so, and the notice clears when it fits again', async ({ page }) => {
  await openApp(page);
  await choose(page, { layout: 'strip-2x6', sheet: '4x6', orientation: 'landscape' });
  await expect(page.locator('.photosheet')).toHaveAttribute('data-cells', '0');
  await expect(page.locator('.ps-status')).toContainText('does not fit');
  await choose(page, { orientation: 'portrait' });
  await expect(page.locator('.photosheet')).toHaveAttribute('data-cells', '8');
  await expect(page.locator('.ps-status')).not.toHaveClass(/ps-error/);
});
