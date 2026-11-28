// Scenario 5: the print view prints the sheet at true physical size.
import { inflateSync } from 'node:zlib';
import { test, expect } from '@playwright/test';
import { choose, loadFile, makeJpeg, openApp } from './helpers.js';

async function stubPrint(page) {
  // window.print() would open a dialog; record the call instead.
  await page.addInitScript(() => {
    window.__printCalls = 0;
    window.print = () => { window.__printCalls += 1; };
  });
}

async function openPrintView(page, { sheet, orientation = 'portrait', layout = 'passport-us' }) {
  await openApp(page);
  const buffer = await makeJpeg(page, { kind: 'quadrants', w: 800, h: 1000, marker: 80 });
  await choose(page, { sheet, orientation, layout });
  await loadFile(page, { name: 'q.jpg', mimeType: 'image/jpeg', buffer });
  await page.getByRole('button', { name: 'Print' }).click();
  await expect.poll(() => page.evaluate(() => window.__printCalls)).toBe(1);
}

/** Every @page rule's size and margin in the document's stylesheets. */
function pageRules(page) {
  return page.evaluate(() => [...document.styleSheets].flatMap((ss) => [...ss.cssRules]
    .filter((r) => r instanceof CSSPageRule)
    .map((r) => ({ size: r.style.getPropertyValue('size'), margin: r.style.getPropertyValue('margin') }))));
}

const CASES = [
  { sheet: 'letter', orientation: 'portrait', page: '8.5in 11in', css: [816, 1056], pt: [612, 792] },
  { sheet: 'letter', orientation: 'landscape', page: '11in 8.5in', css: [1056, 816], pt: [792, 612] },
  { sheet: 'a4', orientation: 'portrait', page: '210mm 297mm', css: [793.7, 1122.5], pt: [595.3, 841.9] },
];

for (const c of CASES) {
  test(`scenario 5: ${c.sheet} ${c.orientation} prints at true size (@page ${c.page})`, async ({ page }) => {
    await stubPrint(page);
    await openPrintView(page, c);
    expect(await pageRules(page)).toEqual([{ size: c.page, margin: '0px' }]);

    await page.emulateMedia({ media: 'print' });
    const img = page.locator('body > .photosheet-print > img');
    await expect(img).toBeVisible();
    const m = await img.evaluate((el) => {
      const r = el.getBoundingClientRect();
      r.x += scrollX;
      r.y += scrollY;
      const cs = getComputedStyle(el);
      return {
        x: r.x, y: r.y, w: r.width, h: r.height, cssW: cs.width,
        naturalW: el.naturalWidth, naturalH: el.naturalHeight,
        appHidden: getComputedStyle(document.querySelector('.photosheet')).display === 'none',
      };
    });
    // CSS px are 1/96 in: the image's CSS box is exactly the sheet's physical size
    expect(m.x).toBe(0);
    expect(m.y).toBe(0);
    expect(Math.abs(m.w - c.css[0])).toBeLessThan(0.5);
    expect(Math.abs(m.h - c.css[1])).toBeLessThan(0.5);
    expect(Math.abs(parseFloat(m.cssW) - c.css[0])).toBeLessThan(0.5);
    expect(m.appHidden).toBe(true);
    // the printed image is the full 300 DPI render: a 2 in passport cell is 600 px of it
    expect(Math.round((m.naturalW / m.w) * 96)).toBe(300);

    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await expect(page.locator('.photosheet-print')).toHaveCount(0);
    expect(await pageRules(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.className)).toBe('');
  });
}

test('scenario 5: Chrome prints Letter as one 8.5x11 in page with the sheet unscaled', async ({ page }) => {
  await stubPrint(page);
  await openPrintView(page, { sheet: 'letter' });
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const text = pdf.toString('latin1');
  const boxes = [...text.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((x) => [+x[1], +x[2]]);
  expect(boxes).toEqual([[612, 792]]); // one page, 8.5 x 11 in in points

  // The image is placed with a matrix scaling it to the full page (612 x 792 pt),
  // i.e. no fit-to-page shrink: 2550 px / 8.5 in = 300 px per inch.
  const streams = [...text.matchAll(/\/Filter\s*\/FlateDecode[^>]*>>\s*stream\r?\n/g)].map((mt) => {
    const start = mt.index + mt[0].length;
    const end = text.indexOf('endstream', start);
    try {
      return inflateSync(pdf.subarray(start, end)).toString('latin1');
    } catch {
      return '';
    }
  });
  const content = streams.join('\n');
  // Replay q/Q/cm and record the transform in force at each image draw (Do).
  const draws = [];
  const stack = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const nums = [];
  for (const tok of content.split(/\s+/)) {
    if (/^-?[\d.]+$/.test(tok)) { nums.push(Number(tok)); continue; }
    if (tok === 'q') stack.push(ctm);
    else if (tok === 'Q') ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (tok === 'cm') {
      const [a, b, c, d, e, f] = nums.slice(-6);
      ctm = [
        a * ctm[0] + b * ctm[2], a * ctm[1] + b * ctm[3],
        c * ctm[0] + d * ctm[2], c * ctm[1] + d * ctm[3],
        e * ctm[0] + f * ctm[2] + ctm[4], e * ctm[1] + f * ctm[3] + ctm[5],
      ];
    } else if (tok === 'Do') draws.push(ctm);
    nums.length = 0;
  }
  // The embedded image is the full 2550x3300 render...
  expect(text).toMatch(/\/Subtype \/Image\s*\/Width 2550\s*\/Height 3300/);
  // ...drawn once, covering the whole 612x792 pt page from its corner: no shrink.
  expect(draws.length, `content: ${content.slice(0, 400)}`).toBe(1);
  const [a, , , d, e, f] = draws[0];
  expect(Math.abs(Math.abs(a) - 612)).toBeLessThan(0.5);
  expect(Math.abs(Math.abs(d) - 792)).toBeLessThan(0.5);
  expect(Math.abs(e)).toBeLessThan(0.5);
  expect(Math.abs(f - (d < 0 ? 792 : 0))).toBeLessThan(0.5);
  // so a 600 px (2 in) passport cell measures 144 pt = 2 in on paper
  expect((600 * Math.abs(a)) / 2550).toBeCloseTo(144, 1);
});
