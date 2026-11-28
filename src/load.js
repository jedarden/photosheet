// File -> upright, memory-bounded ImageBitmap.
//
// The browser decodes and applies EXIF orientation
// (`imageOrientation: 'from-image'`). When it cannot decode a HEIC/HEIF file
// (Chrome and Firefox), the vendored heic2any decoder is loaded on demand from
// `assetBase` and the file is converted to PNG first. Nothing leaves the device.

import { boundedSize } from './geometry.js';

export const MAX_EDGE = 4096;
export const HEIC2ANY_PATH = 'vendor/heic2any/heic2any.min.js';

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);

/** True if the bytes are an ISO-BMFF file whose brand marks HEIC/HEIF. */
export function sniffHeif(bytes) {
  if (!bytes || bytes.length < 12) return false;
  const ascii = (a, b) => String.fromCharCode(...bytes.subarray(a, b));
  if (ascii(4, 8) !== 'ftyp') return false;
  if (HEIF_BRANDS.has(ascii(8, 12))) return true;
  const boxLen = Math.min(bytes.length, (bytes[0] << 24 >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3]);
  for (let i = 16; i + 4 <= boxLen; i += 4) {
    if (HEIF_BRANDS.has(ascii(i, i + 4))) return true;
  }
  return false;
}

export function looksHeif(file, head) {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  return type === 'image/heic' || type === 'image/heif' ||
    name.endsWith('.heic') || name.endsWith('.heif') || sniffHeif(head);
}

let heicPromise = null;

/** Load the vendored heic2any once (classic UMD script -> window.heic2any). */
export function loadHeic2any(assetBase) {
  if (globalThis.heic2any) return Promise.resolve(globalThis.heic2any);
  if (!heicPromise) {
    heicPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = new URL(HEIC2ANY_PATH, assetBase).href;
      s.async = true;
      s.onload = () => (globalThis.heic2any ? resolve(globalThis.heic2any)
        : reject(new Error('heic2any did not initialise')));
      s.onerror = () => reject(new Error(`could not load ${s.src}`));
      document.head.appendChild(s);
    }).catch((e) => {
      heicPromise = null;
      throw e;
    });
  }
  return heicPromise;
}

/**
 * Decode a File/Blob into an upright ImageBitmap at most MAX_EDGE on the long
 * edge. Resolves `{ bitmap, w, h, decoder }` where decoder is 'native' or
 * 'heic2any'.
 */
export async function loadImage(file, { assetBase, maxEdge = MAX_EDGE } = {}) {
  let bitmap;
  let decoder = 'native';
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
    if (!looksHeif(file, head)) {
      throw new Error(`Could not read ${file.name || 'this file'} as an image.`);
    }
    const heic2any = await loadHeic2any(assetBase);
    let png;
    try {
      png = await heic2any({ blob: file, toType: 'image/png' });
    } catch (e) {
      throw new Error(`Could not decode HEIC ${file.name || ''}: ${e && (e.message || e.code || e)}`);
    }
    bitmap = await createImageBitmap(Array.isArray(png) ? png[0] : png);
    decoder = 'heic2any';
  }
  const size = boundedSize(bitmap.width, bitmap.height, maxEdge);
  if (size.scaled) {
    const small = await createImageBitmap(bitmap, {
      resizeWidth: size.w, resizeHeight: size.h, resizeQuality: 'high',
    });
    bitmap.close();
    bitmap = small;
  }
  return { bitmap, w: bitmap.width, h: bitmap.height, decoder };
}
