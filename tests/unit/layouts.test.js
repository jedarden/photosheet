import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCells, cutLines, frameRects, getLayout, LAYOUTS, printSize, sheetPx, SHEETS,
} from '../../src/layouts.js';

test('sheet pixel sizes at 300 DPI', () => {
  assert.deepEqual(sheetPx('4x6'), { w: 1200, h: 1800 });
  assert.deepEqual(sheetPx('4x6', 'landscape'), { w: 1800, h: 1200 });
  assert.deepEqual(sheetPx('5x7'), { w: 1500, h: 2100 });
  assert.deepEqual(sheetPx('letter'), { w: 2550, h: 3300 });
  assert.deepEqual(sheetPx('a4'), { w: 2480, h: 3508 });
});

test('scenario 1: wallet-2x3 on 4x6 portrait is four 600x900 cells filling 1200x1800', () => {
  const s = computeCells('4x6', 'wallet-2x3', 'portrait');
  assert.equal(s.width, 1200);
  assert.equal(s.height, 1800);
  assert.deepEqual(s.cells.map(({ x, y, w, h }) => [x, y, w, h]), [
    [0, 0, 600, 900], [600, 0, 600, 900], [0, 900, 600, 900], [600, 900, 600, 900],
  ]);
});

test('scenario 2: passport-us on 4x6 is six 600x600 cells, 2 across and 3 down', () => {
  const s = computeCells('4x6', 'passport-us');
  assert.equal(s.cells.length, 6);
  assert.ok(s.cells.every((c) => c.w === 600 && c.h === 600));
  assert.deepEqual([...new Set(s.cells.map((c) => c.x))], [0, 600]);
  assert.deepEqual([...new Set(s.cells.map((c) => c.y))], [0, 600, 1200]);
});

test('leftover space is split evenly as a centred margin', () => {
  const s = computeCells('letter', 'passport-us');
  // 2550/600 -> 4 columns (150 px spare), 3300/600 -> 5 rows (300 px spare)
  assert.equal(s.cells.length, 20);
  assert.equal(Math.min(...s.cells.map((c) => c.x)), 75);
  assert.equal(Math.min(...s.cells.map((c) => c.y)), 150);
  const right = Math.max(...s.cells.map((c) => c.x + c.w));
  assert.equal(2550 - right, 75);
});

test('35x45 mm passport cells are 413x531 px', () => {
  const s = computeCells('4x6', 'passport-35x45');
  assert.ok(s.cells.length >= 4);
  assert.ok(s.cells.every((c) => c.w === 413 && c.h === 531));
});

test('55x85 mm photocards use exact 300-DPI dimensions and centred packing', () => {
  const portrait = computeCells('4x6', 'photocard-55x85');
  assert.deepEqual(portrait.cells.map(({ x, y, w, h }) => [x, y, w, h]), [
    [275, 398, 650, 1004],
  ]);
  const landscape = computeCells('4x6', 'photocard-55x85', 'landscape');
  assert.deepEqual(landscape.cells.map(({ x, y, w, h }) => [x, y, w, h]), [
    [250, 98, 650, 1004], [900, 98, 650, 1004],
  ]);
});

test('contact cells respect their own rows and columns and use distinct photos in order', () => {
  const defaults = computeCells('4x6', 'contact', 'portrait', { photoCount: 16 });
  assert.equal(defaults.cells.length, 16);
  assert.ok(defaults.cells.every((c) => c.w === 300 && c.h === 450));
  assert.deepEqual(defaults.cells.map((c) => c.photoIndex), Array.from({ length: 16 }, (_, i) => i));

  const custom = computeCells('4x6', 'contact', 'portrait', {
    contactRows: 2, contactCols: 2, photoCount: 4,
  });
  assert.deepEqual(custom.cells.map(({ x, y, w, h, photoIndex }) => [x, y, w, h, photoIndex]), [
    [0, 0, 600, 900, 0], [600, 0, 600, 900, 1],
    [0, 900, 600, 900, 2], [600, 900, 600, 900, 3],
  ]);
});

test('poster mosaic geometry is one full 4x6 portrait tile', () => {
  const tile = computeCells('4x6', 'poster-mosaic', 'portrait', { mosaicRows: 2, mosaicCols: 2 });
  assert.deepEqual([tile.width, tile.height], [1200, 1800]);
  assert.deepEqual(tile.cells.map(({ x, y, w, h }) => [x, y, w, h]), [[0, 0, 1200, 1800]]);
});

test('wallet-2.5x3.5 packs by orientation', () => {
  assert.equal(computeCells('4x6', 'wallet-2.5x3.5', 'portrait').cells.length, 1);
  assert.equal(computeCells('4x6', 'wallet-2.5x3.5', 'landscape').cells.length, 2);
  assert.equal(computeCells('letter', 'wallet-2.5x3.5').cells.length, 9);
});

test('strip-2x6: two strips of four frames on 4x6 portrait, none in landscape', () => {
  const s = computeCells('4x6', 'strip-2x6', 'portrait', { photoCount: 4 });
  assert.equal(s.cells.length, 8);
  assert.deepEqual(s.cells.map((c) => c.photoIndex), [0, 1, 2, 3, 0, 1, 2, 3]);
  const strips = new Set(s.cells.map((c) => JSON.stringify(c.cut)));
  assert.equal(strips.size, 2);
  for (const c of s.cells) {
    assert.ok(c.x >= c.cut.x && c.x + c.w <= c.cut.x + c.cut.w);
    assert.ok(c.y >= c.cut.y && c.y + c.h <= c.cut.y + c.cut.h);
    assert.equal(c.w, 540);
  }
  assert.equal(computeCells('4x6', 'strip-2x6', 'landscape').cells.length, 0);
});

test('frameRects stacks equal frames with padding', () => {
  const f = frameRects({ x: 0, y: 0, w: 600, h: 1800 }, { count: 4, padIn: 0.1, gapIn: 1 / 15 });
  assert.equal(f.length, 4);
  assert.ok(f.every((r) => r.w === 540 && r.h === 420 && r.x === 30));
  assert.deepEqual(f.map((r) => r.y), [30, 470, 910, 1350]);
});

test('grid uses rows x columns and shares the sheet', () => {
  const s = computeCells('4x6', 'grid', 'portrait', { rows: 3, cols: 2 });
  assert.equal(s.cells.length, 6);
  assert.ok(s.cells.every((c) => c.w === 600 && c.h === 600));
  const s2 = computeCells('5x7', 'grid', 'landscape', { rows: 4, cols: 7 });
  assert.equal(s2.cells.length, 28);
  assert.ok(s2.cells.every((c) => c.w === 300 && c.h === 375));
  // out-of-range values are clamped
  assert.equal(computeCells('4x6', 'grid', 'portrait', { rows: 99, cols: 0 }).cells.length, 12);
});

test('border: one cell matching the photo aspect inside a 0.25 in border', () => {
  const wide = computeCells('4x6', 'border', 'landscape', { aspect: 3 / 2 });
  assert.equal(wide.cells.length, 1);
  const [c] = wide.cells;
  assert.ok(c.x >= 75 && c.y >= 75);
  assert.ok(Math.abs(c.w / c.h - 1.5) < 0.01);
  assert.equal(c.h, 1050); // height-limited: 1200 - 2*75
  const tall = computeCells('4x6', 'border', 'landscape', { aspect: 0.8 }).cells[0];
  assert.equal(tall.h, 1050);
  assert.equal(tall.w, 840);
  assert.equal(tall.x, (1800 - 840) / 2);
});

test('photos are assigned to cells round-robin', () => {
  const s = computeCells('4x6', 'passport-us', 'portrait', { photoCount: 2 });
  assert.deepEqual(s.cells.map((c) => c.photoIndex), [0, 1, 0, 1, 0, 1]);
});

test('every layout fits every sheet in at least one orientation', () => {
  for (const sheet of SHEETS) {
    for (const layout of LAYOUTS) {
      const n = Math.max(
        computeCells(sheet, layout, 'portrait').cells.length,
        computeCells(sheet, layout, 'landscape').cells.length,
      );
      assert.ok(n > 0, `${layout.id} on ${sheet.id}`);
    }
  }
});

test('cells never overlap and stay on the sheet', () => {
  for (const sheet of SHEETS) {
    for (const layout of LAYOUTS) {
      for (const o of ['portrait', 'landscape']) {
        const s = computeCells(sheet, layout, o, { rows: 3, cols: 4, aspect: 1.3 });
        for (const [i, a] of s.cells.entries()) {
          assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= s.width && a.y + a.h <= s.height);
          for (const b of s.cells.slice(i + 1)) {
            const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
            assert.ok(!overlap, `${layout.id}/${sheet.id}/${o}`);
          }
        }
      }
    }
  }
});

test('cut lines: 1 px, shared edges drawn once', () => {
  const s = computeCells('4x6', 'passport-us');
  const lines = cutLines(s.cells);
  assert.ok(lines.every((l) => l.w === 1 || l.h === 1));
  const vx = [...new Set(lines.filter((l) => l.w === 1).map((l) => l.x))].sort((a, b) => a - b);
  assert.deepEqual(vx, [0, 600, 1199]);
  const hy = [...new Set(lines.filter((l) => l.h === 1).map((l) => l.y))].sort((a, b) => a - b);
  assert.deepEqual(hy, [0, 600, 1200, 1799]);
});

test('cut lines outline whole strips, not frames', () => {
  const s = computeCells('4x6', 'strip-2x6');
  const lines = cutLines(s.cells);
  const vx = [...new Set(lines.filter((l) => l.w === 1).map((l) => l.x))].sort((a, b) => a - b);
  assert.deepEqual(vx, [0, 600, 1199]);
});

test('print sizes are physical CSS lengths', () => {
  assert.deepEqual(printSize('letter'), { width: '8.5in', height: '11in', page: '8.5in 11in' });
  assert.deepEqual(printSize('letter', 'landscape'), { width: '11in', height: '8.5in', page: '11in 8.5in' });
  assert.deepEqual(printSize('a4'), { width: '210mm', height: '297mm', page: '210mm 297mm' });
});

test('unknown ids throw', () => {
  assert.throws(() => getLayout('nope'), /unknown layout/);
  assert.throws(() => sheetPx('nope'), /unknown sheet/);
});
