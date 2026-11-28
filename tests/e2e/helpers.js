// Shared e2e helpers. Every test image is synthetic (drawn on a canvas in the
// page); no photograph of anyone is used. The oracle is the exported JPEG,
// decoded here in Node with jpeg-js.
import { readFile } from 'node:fs/promises';
import jpeg from 'jpeg-js';
import { expect } from '@playwright/test';

export const RED = [220, 30, 30];
export const GREEN = [30, 170, 60];
export const BLUE = [30, 60, 210];
export const YELLOW = [235, 200, 30];
export const BLACK = [0, 0, 0];
export const CYAN = [0, 200, 220];
export const MAGENTA = [220, 0, 220];

/**
 * Draw a synthetic image in the page and return JPEG bytes (no EXIF).
 * kind 'quadrants': red/green/blue/yellow quadrants (TL/TR/BL/BR), a black
 *   square of side `marker` at the centre, optional cyan vertical bars centred
 *   at image x = `bars` (10 px wide) and magenta stripes of `edge` px on the
 *   left and right edges.
 * kind 'halves': left half red, right half blue.
 */
export async function makeJpeg(page, spec) {
  const arr = await page.evaluate(async (s) => {
    const c = new OffscreenCanvas(s.w, s.h);
    const g = c.getContext('2d');
    const fill = (rgb, x, y, w, h) => { g.fillStyle = `rgb(${rgb.join(',')})`; g.fillRect(x, y, w, h); };
    if (s.kind === 'halves') {
      fill(s.colors.red, 0, 0, s.w / 2, s.h);
      fill(s.colors.blue, s.w / 2, 0, s.w / 2, s.h);
    } else {
      fill(s.colors.red, 0, 0, s.w / 2, s.h / 2);
      fill(s.colors.green, s.w / 2, 0, s.w / 2, s.h / 2);
      fill(s.colors.blue, 0, s.h / 2, s.w / 2, s.h / 2);
      fill(s.colors.yellow, s.w / 2, s.h / 2, s.w / 2, s.h / 2);
      for (const bx of s.bars || []) fill(s.colors.cyan, bx - 5, 0, 10, s.h);
      if (s.edge) {
        fill(s.colors.magenta, 0, 0, s.edge, s.h);
        fill(s.colors.magenta, s.w - s.edge, 0, s.edge, s.h);
      }
      const m = s.marker || 0;
      if (m) fill([0, 0, 0], s.w / 2 - m / 2, s.h / 2 - m / 2, m, m);
    }
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    return [...new Uint8Array(await blob.arrayBuffer())];
  }, { ...spec, colors: { red: RED, green: GREEN, blue: BLUE, yellow: YELLOW, cyan: CYAN, magenta: MAGENTA } });
  return Buffer.from(arr);
}

/** Insert an EXIF APP1 segment carrying `orientation` right after SOI/APP0. */
export function withExifOrientation(jpegBytes, orientation) {
  const tiff = Buffer.from([
    0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // "II", 42, IFD0 at 8
    0x01, 0x00, // one entry
    0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, orientation, 0x00, 0x00, 0x00, // Orientation SHORT
    0x00, 0x00, 0x00, 0x00, // no next IFD
  ]);
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
  const seg = Buffer.concat([Buffer.from([0xff, 0xe1, (payload.length + 2) >> 8, (payload.length + 2) & 0xff]), payload]);
  let at = 2;
  if (jpegBytes[2] === 0xff && jpegBytes[3] === 0xe0) at = 4 + ((jpegBytes[4] << 8) | jpegBytes[5]);
  return Buffer.concat([jpegBytes.subarray(0, at), seg, jpegBytes.subarray(at)]);
}

/**
 * Open the standalone page. Unless `faces` is true, requests for the face
 * runtime and models are refused, so passport layouts fall back to the
 * centre crop at once: the Phase 1 specs test layout and export, and loading
 * ~15 MB of models into the remote browser for each of them would only slow
 * the suite down. face.spec.js and the privacy spec load the real models.
 */
export async function openApp(page, query = '', { faces = false } = {}) {
  if (!faces) await page.route(/\/(vendor\/mediapipe|models)\//, (route) => route.abort());
  await page.goto(`/index.html${query}`);
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'empty');
}

export async function choose(page, { layout, sheet, orientation, cutLines, autoCrop, guides } = {}) {
  if (sheet) await page.getByLabel('Sheet').selectOption(sheet);
  if (orientation) await page.getByLabel('Orientation').selectOption(orientation);
  if (layout) await page.getByLabel('Layout').selectOption(layout);
  if (cutLines !== undefined) await page.getByLabel('Cut lines').setChecked(cutLines);
  if (autoCrop !== undefined) await page.getByLabel('Keep faces in frame').setChecked(autoCrop);
  if (guides !== undefined) await page.getByLabel('Face guides').setChecked(guides);
}

export async function loadFile(page, file) {
  await page.locator('input[name=photos]').setInputFiles(file);
  await expect(page.locator('.photosheet')).toHaveAttribute('data-state', 'ready', { timeout: 30_000 });
}

/** Click Download and return { bytes, name, image } with the decoded JPEG. */
export async function download(page, testInfo, label = 'sheet') {
  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download JPEG' }).click(),
  ]);
  const path = testInfo.outputPath(`${label}-${dl.suggestedFilename()}`);
  await dl.saveAs(path);
  const bytes = await readFile(path);
  return { bytes, name: dl.suggestedFilename(), image: jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true }) };
}

/** Mean RGB over a (2r+1)² box centred on (x, y). */
export function sample(img, x, y, r = 2) {
  x = Math.round(x);
  y = Math.round(y);
  const acc = [0, 0, 0];
  let n = 0;
  for (let j = y - r; j <= y + r; j += 1) {
    for (let i = x - r; i <= x + r; i += 1) {
      const o = (j * img.width + i) * 4;
      acc[0] += img.data[o]; acc[1] += img.data[o + 1]; acc[2] += img.data[o + 2];
      n += 1;
    }
  }
  return acc.map((v) => Math.round(v / n));
}

export const luma = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

export function expectColor(img, x, y, rgb, tol = 40, what = '') {
  const got = sample(img, x, y);
  const ok = got.every((v, i) => Math.abs(v - rgb[i]) <= tol);
  expect(ok, `${what} pixel (${x},${y}) = ${got}, want ≈ ${rgb}`).toBe(true);
}

/** JFIF density bytes: units, Xdensity, Ydensity right after "JFIF\0" + version. */
export function jfifDensity(bytes) {
  expect([...bytes.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]);
  expect(bytes.subarray(6, 11).toString('binary')).toBe('JFIF\0');
  return { units: bytes[13], x: bytes.readUInt16BE(14), y: bytes.readUInt16BE(16) };
}

/** Vertical centre (in cell coordinates) of the dark marker along column x. */
export function markerCentreY(img, cell, x) {
  const ys = [];
  for (let y = cell.y; y < cell.y + cell.h; y += 1) {
    if (luma(sample(img, cell.x + x, y, 0)) < 40) ys.push(y - cell.y);
  }
  return ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : NaN;
}

/** Mean absolute difference between two same-size regions of one image. */
export function regionDiff(img, a, b) {
  let sum = 0;
  let n = 0;
  for (let y = 0; y < a.h; y += 3) {
    for (let x = 0; x < a.w; x += 3) {
      const oa = ((a.y + y) * img.width + a.x + x) * 4;
      const ob = ((b.y + y) * img.width + b.x + x) * 4;
      for (let k = 0; k < 3; k += 1) sum += Math.abs(img.data[oa + k] - img.data[ob + k]);
      n += 3;
    }
  }
  return sum / n;
}

/** Mean absolute difference of the same region in two images. */
export function crossDiff(imgA, imgB, r) {
  let sum = 0;
  let n = 0;
  for (let y = r.y; y < r.y + r.h; y += 3) {
    for (let x = r.x; x < r.x + r.w; x += 3) {
      const o = (y * imgA.width + x) * 4;
      for (let k = 0; k < 3; k += 1) sum += Math.abs(imgA.data[o + k] - imgB.data[o + k]);
      n += 3;
    }
  }
  return sum / n;
}
