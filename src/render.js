// Draw a sheet onto a 300-DPI canvas and export it as a JPEG with JFIF density.

import { cutLines } from './layouts.js';
import { sourceRect } from './geometry.js';
import { setJfifDensity } from './jfif.js';
import { DPI } from './layouts.js';

export const CUT_COLOR = '#bbbbbb';
export const JPEG_QUALITY = 0.95;

/**
 * @param {CanvasRenderingContext2D} ctx context of a canvas sized to the sheet
 * @param {{width:number,height:number,cells:Array}} sheet output of computeCells
 * @param {Array<{bitmap:ImageBitmap,w:number,h:number,crop:object}>} photos
 * @param {{cutLines?: boolean}} opts
 */
export function drawSheet(ctx, sheet, photos, opts = {}) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (photos.length) {
    for (const cell of sheet.cells) {
      const p = photos[cell.photoIndex % photos.length];
      if (!p) continue;
      const r = sourceRect({ w: p.w, h: p.h }, cell, p.crop);
      ctx.drawImage(p.bitmap, r.sx, r.sy, r.sw, r.sh, cell.x, cell.y, cell.w, cell.h);
    }
  } else {
    ctx.fillStyle = '#f1f3f5';
    for (const cell of sheet.cells) ctx.fillRect(cell.x, cell.y, cell.w, cell.h);
  }
  if (opts.cutLines) {
    ctx.fillStyle = CUT_COLOR;
    for (const l of cutLines(sheet.cells)) ctx.fillRect(l.x, l.y, l.w, l.h);
  }
  ctx.restore();
}

/** Canvas -> JPEG Blob stamped with 300 DPI in its JFIF header. */
export async function exportJpeg(canvas, quality = JPEG_QUALITY) {
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('JPEG encoding failed'))),
      'image/jpeg', quality);
  });
  const bytes = setJfifDensity(new Uint8Array(await blob.arrayBuffer()), DPI);
  return new Blob([bytes], { type: 'image/jpeg' });
}
