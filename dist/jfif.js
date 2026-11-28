// Set the JFIF APP0 pixel density on a JPEG byte array.
//
// `canvas.toBlob('image/jpeg')` writes no meaningful DPI (Chrome emits a JFIF
// header with aspect-ratio-only density), so print labs and photo apps would
// guess the print size. This patches the APP0 segment in place, or inserts one
// directly after SOI when the encoder wrote none.

const SOI = [0xff, 0xd8];

/**
 * @param {Uint8Array} bytes JPEG file
 * @param {number} dpi dots per inch for both axes (1..65535)
 * @returns {Uint8Array} a JPEG whose JFIF header says `dpi × dpi` dots per inch
 */
export function setJfifDensity(bytes, dpi = 300) {
  if (!(bytes instanceof Uint8Array)) bytes = new Uint8Array(bytes);
  if (bytes[0] !== SOI[0] || bytes[1] !== SOI[1]) {
    throw new Error('photosheet: not a JPEG (missing SOI)');
  }
  const d = Math.round(dpi);
  if (!(d >= 1 && d <= 0xffff)) throw new Error(`photosheet: bad DPI ${dpi}`);

  const app0 = findJfifApp0(bytes);
  if (app0 >= 0) {
    const out = bytes.slice();
    writeDensity(out, app0, d);
    return out;
  }
  const seg = new Uint8Array([
    0xff, 0xe0, 0x00, 0x10, // APP0, length 16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x01, // version 1.01
    0x01, 0x00, 0x00, 0x00, 0x00, // units = dpi, densities (filled below)
    0x00, 0x00, // no thumbnail
  ]);
  writeDensity(seg, 0, d);
  const out = new Uint8Array(bytes.length + seg.length);
  out.set(bytes.subarray(0, 2), 0);
  out.set(seg, 2);
  out.set(bytes.subarray(2), 2 + seg.length);
  return out;
}

/** Read `{ units, x, y }` from the JFIF APP0 segment, or null if there is none. */
export function readJfifDensity(bytes) {
  const at = findJfifApp0(bytes);
  if (at < 0) return null;
  return {
    units: bytes[at + 11],
    x: (bytes[at + 12] << 8) | bytes[at + 13],
    y: (bytes[at + 14] << 8) | bytes[at + 15],
  };
}

// Offset of the 0xFF of a JFIF APP0 marker among the header segments, or -1.
function findJfifApp0(bytes) {
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS / EOI: header is over
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    if (
      marker === 0xe0 && len >= 16 &&
      bytes[i + 4] === 0x4a && bytes[i + 5] === 0x46 && bytes[i + 6] === 0x49 &&
      bytes[i + 7] === 0x46 && bytes[i + 8] === 0x00
    ) {
      return i;
    }
    i += 2 + len;
  }
  return -1;
}

function writeDensity(buf, at, d) {
  buf[at + 11] = 1; // units: dots per inch
  buf[at + 12] = d >> 8;
  buf[at + 13] = d & 0xff;
  buf[at + 14] = d >> 8;
  buf[at + 15] = d & 0xff;
}
