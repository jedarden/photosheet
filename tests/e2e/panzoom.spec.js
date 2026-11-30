// Scenario 4: dragging inside a cell moves every copy of that photo; zoom by
// wheel, pinch and keys; reloading restores defaults (no photo data persisted).
import { test, expect } from '@playwright/test';
import {
  choose, crossDiff, download, loadFile, luma, makeJpeg, markerCentreY, openApp, regionDiff, sample,
} from './helpers.js';

const CELL = 600;
const cellRect = (i) => ({ x: (i % 2) * CELL, y: Math.floor(i / 2) * CELL, w: CELL, h: CELL });

/** Dark-pixel run length of the marker along the cell's centre column. */
function markerHeight(img, cell) {
  let n = 0;
  for (let y = cell.y; y < cell.y + cell.h; y += 1) {
    if (luma(sample(img, cell.x + CELL / 2, y, 0)) < 40) n += 1;
  }
  return n;
}

async function setup(page) {
  await openApp(page);
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  await choose(page, { layout: 'passport-us', sheet: '4x6', cutLines: false });
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  return buffer;
}

test('scenario 4: drag moves every copy; reload restores defaults', async ({ page }, testInfo) => {
  const buffer = await setup(page);
  const before = (await download(page, testInfo, 'before')).image;
  for (let i = 0; i < 6; i += 1) {
    expect(Math.abs(markerCentreY(before, cellRect(i), CELL / 2) - 300)).toBeLessThanOrEqual(3);
  }

  // Drag the first cell down. The square cell shows 800x800 of the 4:5 photo
  // at scale 0.75, so there are 75 sheet px of vertical room each way.
  const canvasBox = await page.locator('.ps-canvas').boundingBox();
  const k = 1200 / canvasBox.width; // sheet px per CSS px
  const dragCss = Math.round(40 / k);
  const box = await page.locator('.ps-cell[data-index="0"]').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx, cy + dragCss / 2, { steps: 4 });
  await page.mouse.move(cx, cy + dragCss, { steps: 4 });
  await page.mouse.up();

  const after = (await download(page, testInfo, 'after')).image;
  const expected = 300 + dragCss * k;
  for (let i = 0; i < 6; i += 1) {
    const y = markerCentreY(after, cellRect(i), CELL / 2);
    expect(Math.abs(y - expected), `cell ${i} marker at ${y}, want ${expected}`).toBeLessThanOrEqual(4);
    if (i) expect(regionDiff(after, cellRect(0), cellRect(i)), `cell ${i} = cell 0`).toBeLessThan(2);
  }

  // Reload with the same file: defaults are back, nothing but prefs stored.
  await page.reload();
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'empty');
  const storage = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
  expect(Object.keys(storage)).toEqual(['photosheet:prefs']);
  expect(storage['photosheet:prefs'].length).toBeLessThan(300);
  expect(Object.keys(JSON.parse(storage['photosheet:prefs'])).sort())
    .toEqual(['autoCrop', 'captions', 'cols', 'contactCols', 'contactRows', 'cutLines', 'guides',
      'layout', 'mosaicCols', 'mosaicRows', 'orientation', 'rows', 'sheet']);
  await expect(page.getByLabel('Layout')).toHaveValue('passport-us');
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  const reloaded = (await download(page, testInfo, 'reloaded')).image;
  expect(Math.abs(markerCentreY(reloaded, cellRect(0), CELL / 2) - 300)).toBeLessThanOrEqual(3);
  for (let i = 0; i < 6; i += 1) {
    expect(crossDiff(reloaded, before, cellRect(i)), `cell ${i} back to default`).toBeLessThan(1);
    expect(crossDiff(after, before, cellRect(i)), `cell ${i} had moved`).toBeGreaterThan(5);
  }
});

test('wheel, pinch and keyboard zoom/pan apply to every copy', async ({ page }, testInfo) => {
  await setup(page);
  const base = markerHeight((await download(page, testInfo, 'base')).image, cellRect(0));
  expect(Math.abs(base - 60)).toBeLessThanOrEqual(3); // 80 px marker at scale 0.75

  // wheel up over cell 2 zooms in by exp(240 * 0.0015) ≈ 1.433
  const box = await page.locator('.ps-cell[data-index="2"]').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -240);
  let img = (await download(page, testInfo, 'wheel')).image;
  for (const i of [0, 3, 5]) {
    expect(Math.abs(markerHeight(img, cellRect(i)) - 60 * Math.exp(0.36))).toBeLessThanOrEqual(4);
  }

  // two-pointer pinch on cell 1: spread from 100 px apart to 150 px -> x1.5
  await page.locator('.ps-cell[data-index="1"]').evaluate((cell) => {
    const r = cell.getBoundingClientRect();
    const mid = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const ev = (type, id, x) => cell.dispatchEvent(new PointerEvent(type, {
      pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: mid.y,
      bubbles: true, cancelable: true,
    }));
    ev('pointerdown', 1, mid.x - 50);
    ev('pointerdown', 2, mid.x + 50);
    ev('pointermove', 2, mid.x + 75);
    ev('pointermove', 1, mid.x - 75);
    ev('pointerup', 1, mid.x - 75);
    ev('pointerup', 2, mid.x + 75);
  });
  img = (await download(page, testInfo, 'pinch')).image;
  const pinched = 60 * Math.exp(0.36) * 1.5;
  expect(Math.abs(markerHeight(img, cellRect(4)) - pinched)).toBeLessThanOrEqual(5);

  // keyboard: "0" resets, "+" zooms x1.1, ArrowDown moves 24 sheet px
  const cell = page.locator('.ps-cell[data-index="5"]');
  await cell.focus();
  await page.keyboard.press('0');
  await page.keyboard.press('+');
  await page.keyboard.press('ArrowDown');
  img = (await download(page, testInfo, 'keys')).image;
  for (let i = 0; i < 6; i += 1) {
    expect(Math.abs(markerHeight(img, cellRect(i)) - 66)).toBeLessThanOrEqual(3);
    expect(Math.abs(markerCentreY(img, cellRect(i), CELL / 2) - 324)).toBeLessThanOrEqual(3);
  }
});

test('with two photos, dragging one photo leaves the other photo\'s copies alone', async ({ page }, testInfo) => {
  await openApp(page);
  const a = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  const b = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 120 });
  await choose(page, { layout: 'passport-us', sheet: '4x6', cutLines: false });
  await loadFile(page, [
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: a },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: b },
  ]);
  await expect(page.locator('.photosheet')).toHaveAttribute('data-photos', '2');
  const before = (await download(page, testInfo, 'two-before')).image;
  // cells alternate photos: 0,2,4 -> a; 1,3,5 -> b
  expect(Math.abs(markerHeight(before, cellRect(0)) - 60)).toBeLessThanOrEqual(3);
  expect(Math.abs(markerHeight(before, cellRect(1)) - 90)).toBeLessThanOrEqual(3);

  const cell = page.locator('.ps-cell[data-index="1"]');
  await cell.focus();
  await page.keyboard.press('ArrowUp');
  const after = (await download(page, testInfo, 'two-after')).image;
  for (const i of [1, 3, 5]) expect(Math.abs(markerCentreY(after, cellRect(i), 300) - 276)).toBeLessThanOrEqual(3);
  for (const i of [0, 2, 4]) expect(crossDiff(after, before, cellRect(i)), `photo a cell ${i}`).toBeLessThan(1);
  for (const i of [1, 3, 5]) expect(crossDiff(after, before, cellRect(i)), `photo b cell ${i}`).toBeGreaterThan(5);
  for (const i of [0, 2, 4]) expect(Math.abs(markerCentreY(after, cellRect(i), 300) - 300)).toBeLessThanOrEqual(3);
});
