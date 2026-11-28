import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { looksHeif, sniffHeif } from '../../src/load.js';

const ftyp = (major, ...compat) => {
  const brands = [major, '\0\0\0\0', ...compat].join('');
  const size = 8 + brands.length;
  const bytes = new Uint8Array(size);
  bytes.set([0, 0, 0, size]);
  bytes.set([...'ftyp'].map((c) => c.charCodeAt(0)), 4);
  bytes.set([...brands].map((c) => c.charCodeAt(0)), 8);
  return bytes;
};

test('sniffs HEIC/HEIF brands, including compatible brands', () => {
  assert.equal(sniffHeif(ftyp('heic')), true);
  assert.equal(sniffHeif(ftyp('mif1', 'heic')), true);
  assert.equal(sniffHeif(ftyp('isom', 'mp41')), false);
  assert.equal(sniffHeif(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])), false);
  assert.equal(sniffHeif(new Uint8Array(4)), false);
});

test('the committed HEIC fixture sniffs as HEIF', async () => {
  const bytes = new Uint8Array(await readFile(new URL('../fixtures/quadrants.heic', import.meta.url)));
  assert.equal(sniffHeif(bytes.subarray(0, 64)), true);
});

test('looksHeif uses type, extension or content', () => {
  assert.equal(looksHeif({ type: 'image/heic', name: 'a' }, null), true);
  assert.equal(looksHeif({ type: '', name: 'IMG_0001.HEIC' }, null), true);
  assert.equal(looksHeif({ type: '', name: 'x.bin' }, ftyp('heix')), true);
  assert.equal(looksHeif({ type: 'image/jpeg', name: 'x.jpg' }, new Uint8Array(12)), false);
});
