// Pure crop math shared by rendering and the pan/zoom controls.
//
// A photo's crop is `{ cx, cy, scale, rotation }`: the crop centre in
// normalised image coordinates (0..1), a zoom factor >= 1 relative to the
// "cover" fit of the cell, and a rotation in degrees (reserved for v0.2 face
// levelling; Phase 1 always uses 0).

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

/** Clamp a crop so its centre keeps the source rectangle inside the image. */
export function clampCrop(img, cell, crop) {
  const scale = clamp(crop.scale || 1, MIN_SCALE, MAX_SCALE);
  const { sx, sy, sw, sh } = sourceRect(img, cell, { ...crop, scale });
  return { ...crop, scale, cx: (sx + sw / 2) / img.w, cy: (sy + sh / 2) / img.h };
}

/**
 * Pan by a delta measured in cell (sheet) px. Dragging right moves the photo
 * right, which moves the crop centre left.
 */
export function panCrop(img, cell, crop, dx, dy) {
  const { s } = sourceRect(img, cell, crop);
  return clampCrop(img, cell, {
    ...crop,
    cx: crop.cx - dx / s / img.w,
    cy: crop.cy - dy / s / img.h,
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
