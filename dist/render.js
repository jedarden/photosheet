// Draw a sheet onto a 300-DPI canvas and export it as a JPEG with JFIF density.

import { cutLines } from './layouts.js';
import { coverScale, sourceRect } from './geometry.js';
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
      if (sheet.mosaic) drawMosaicCell(ctx, p, cell, sheet.mosaic);
      else drawCell(ctx, p, cell);
      if (cell.caption) drawCaption(ctx, cell);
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

/** Draw one continuous poster crop, sampling only the source slice for this tile. */
export function drawMosaicCell(ctx, photo, cell, { row, col, rows, cols }) {
  const whole = { w: cell.w * cols, h: cell.h * rows };
  const source = sourceRect(photo, whole, photo.crop);
  ctx.drawImage(photo.bitmap,
    source.sx + source.sw * col / cols, source.sy + source.sh * row / rows,
    source.sw / cols, source.sh / rows,
    cell.x, cell.y, cell.w, cell.h);
}

function drawCaption(ctx, cell) {
  const { cut } = cell;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cut.x, cell.y + cell.h, cut.w, cell.captionH);
  ctx.fillStyle = '#222222';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const fontSize = Math.min(28, Math.max(12, Math.floor(cell.captionH * 0.55)));
  ctx.font = `${fontSize}px system-ui, sans-serif`;
  const maxWidth = Math.max(0, cut.w - 16);
  let label = cell.caption;
  while (label.length > 1 && ctx.measureText(label).width > maxWidth) label = label.slice(0, -1);
  if (label !== cell.caption) label = `${label.slice(0, -1)}…`;
  ctx.fillText(label, cut.x + cut.w / 2, cell.y + cell.h + cell.captionH / 2, maxWidth);
}

/**
 * Draw one photo into one cell. An unrotated crop is a plain source-rectangle
 * copy; a rotated one (face levelling) is drawn through a transform clipped to
 * the cell. Pixels are only resampled, never altered.
 */
export function drawCell(ctx, p, cell) {
  const img = { w: p.w, h: p.h };
  const rotation = p.crop.rotation || 0;
  if (!rotation) {
    const r = sourceRect(img, cell, p.crop);
    ctx.drawImage(p.bitmap, r.sx, r.sy, r.sw, r.sh, cell.x, cell.y, cell.w, cell.h);
    return;
  }
  const s = coverScale(img, cell) * (p.crop.scale || 1);
  ctx.save();
  ctx.beginPath();
  ctx.rect(cell.x, cell.y, cell.w, cell.h);
  ctx.clip();
  ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.scale(s, s);
  ctx.drawImage(p.bitmap, -p.crop.cx * p.w, -p.crop.cy * p.h);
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
