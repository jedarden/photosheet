// Pure crop math shared by rendering and the pan/zoom controls.
//
// A photo's crop is `{ cx, cy, scale, rotation }`: the crop centre in
// normalised image coordinates (0..1), a zoom factor >= 1 relative to the
// "cover" fit of the cell, and a rotation in degrees applied to the photo in
// the cell (positive = clockwise on screen). Rotation is 0 except after the
// v0.2 face crop levels the eyes.
//
// Image -> cell mapping: p_cell = C + s * R(rotation) * (p_img - c_img), where
// C is the cell centre, c_img = (cx * w, cy * h) and s = cover * scale.

export const MIN_SCALE = 1;
export const MAX_SCALE = 8;

export function defaultCrop() {
  return { cx: 0.5, cy: 0.5, scale: 1, rotation: 0 };
}

/**
 * Source rectangle (image px) that fills a cell of `cell.w × cell.h` with the
 * given crop, clamped so it never runs off the image.
 */
export function sourceRect(img, cell, crop) {
  const cover = Math.max(cell.w / img.w, cell.h / img.h);
  const s = cover * Math.max(MIN_SCALE, crop.scale || 1);
  const sw = Math.min(img.w, cell.w / s);
  const sh = Math.min(img.h, cell.h / s);
  const sx = clamp(crop.cx * img.w - sw / 2, 0, img.w - sw);
  const sy = clamp(crop.cy * img.h - sh / 2, 0, img.h - sh);
  return { sx, sy, sw, sh, s };
}

/** Cover-fit factor: cell px per image px at scale 1. */
export function coverScale(img, cell) {
  return Math.max(cell.w / img.w, cell.h / img.h);
}

/**
 * Smallest zoom at which a cell rotated by `rotation` degrees still lies
 * inside the image (1 when the rotation is 0).
 */
export function minScaleFor(img, cell, rotation = 0) {
  const t = (rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(t));
  const n = Math.abs(Math.sin(t));
  const need = Math.max((cell.w * c + cell.h * n) / img.w, (cell.w * n + cell.h * c) / img.h);
  return Math.max(MIN_SCALE, need / coverScale(img, cell));
}

/**
 * Clamp a crop so the (possibly rotated) cell stays inside the image: the
 * zoom is kept within [minScaleFor, MAX_SCALE] and the centre is pulled in
 * until the cell's bounding box in image px fits. With rotation 0 this is
 * exactly the source rectangle of sourceRect().
 */
export function clampCrop(img, cell, crop) {
  const rotation = crop.rotation || 0;
  if (!rotation) {
    const scale = clamp(crop.scale || 1, MIN_SCALE, MAX_SCALE);
    const { sx, sy, sw, sh } = sourceRect(img, cell, { ...crop, scale });
    return { ...crop, scale, cx: (sx + sw / 2) / img.w, cy: (sy + sh / 2) / img.h };
  }
  const lo = minScaleFor(img, cell, rotation);
  const scale = clamp(crop.scale || 1, lo, Math.max(lo, MAX_SCALE));
  const s = coverScale(img, cell) * scale;
  const t = (rotation * Math.PI) / 180;
  const c = Math.abs(Math.cos(t));
  const n = Math.abs(Math.sin(t));
  const bx = (cell.w * c + cell.h * n) / (2 * s);
  const by = (cell.w * n + cell.h * c) / (2 * s);
  const x = clamp(crop.cx * img.w, bx, Math.max(bx, img.w - bx));
  const y = clamp(crop.cy * img.h, by, Math.max(by, img.h - by));
  return { ...crop, scale, cx: x / img.w, cy: y / img.h };
}

/** Map a point in image px to cell px (relative to the cell's top-left). */
export function imageToCell(img, cell, crop, p) {
  const s = coverScale(img, cell) * (crop.scale || 1);
  const t = ((crop.rotation || 0) * Math.PI) / 180;
  const dx = p.x - crop.cx * img.w;
  const dy = p.y - crop.cy * img.h;
  return {
    x: cell.w / 2 + s * (dx * Math.cos(t) - dy * Math.sin(t)),
    y: cell.h / 2 + s * (dx * Math.sin(t) + dy * Math.cos(t)),
  };
}

/**
 * Pan by a delta measured in cell (sheet) px. Dragging right moves the photo
 * right, which moves the crop centre left (in the photo's rotated frame).
 */
export function panCrop(img, cell, crop, dx, dy) {
  const s = coverScale(img, cell) * Math.max(MIN_SCALE, crop.scale || 1);
  const t = ((crop.rotation || 0) * Math.PI) / 180;
  const ix = dx * Math.cos(t) + dy * Math.sin(t);
  const iy = -dx * Math.sin(t) + dy * Math.cos(t);
  return clampCrop(img, cell, {
    ...crop,
    cx: crop.cx - ix / s / img.w,
    cy: crop.cy - iy / s / img.h,
  });
}

/** Multiply the zoom by `factor`, keeping the crop centre. */
export function zoomCrop(img, cell, crop, factor) {
  return clampCrop(img, cell, { ...crop, scale: (crop.scale || 1) * factor });
}

/** Scale (w, h) down so the long edge is at most `max`; never scales up. */
export function boundedSize(w, h, max = 4096) {
  const long = Math.max(w, h);
  if (long <= max) return { w, h, scaled: false };
  const k = max / long;
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), scaled: true };
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
