// Pure crop math for face-aware cropping. No DOM, no models: everything here
// takes measured points in image px (upright photo) and returns a crop in the
// `{ cx, cy, scale, rotation }` form used by geometry.js and render.js.
//
// Passport rule (US 2 x 2 in): level the eyes (rotation = -roll), scale so the
// chin-to-crown distance is the layout's target head height, put the eye line
// at the layout's target height above the cell bottom, centre the face midline
// horizontally, then clamp so the cell stays on the photo. Flags say when the
// clamp moved the crop (the photo is too tight around the head) or when the
// photo has fewer pixels than the printed cell.

import { DPI } from '../layouts.js';
import { clampCrop, coverScale, imageToCell, MAX_SCALE } from '../geometry.js';

/** Head and eye rule of a layout in cell px (300 DPI), or null if it has none. */
export function faceRule(layout) {
  const f = layout && layout.face;
  if (!f) return null;
  const eye = f.eyeFromBottomIn;
  return {
    headPx: [f.headIn[0] * DPI, f.headIn[1] * DPI],
    targetPx: f.target * DPI,
    eyeFromBottomPx: [eye[0] * DPI, eye[1] * DPI],
    eyeTargetFromBottomPx: (f.eyeTargetIn ?? (eye[0] + eye[1]) / 2) * DPI,
    background: f.background || 'white',
  };
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Levelled frame of a face: `e` runs along the eye line (left to right in the
 * photo), `d` points down the face perpendicular to it. Returns the roll angle
 * (radians, positive when the photo's right eye is lower) and projections.
 */
export function faceFrame(eyeA, eyeB) {
  const [a, b] = eyeA.x <= eyeB.x ? [eyeA, eyeB] : [eyeB, eyeA];
  const roll = Math.atan2(b.y - a.y, b.x - a.x);
  const e = { x: Math.cos(roll), y: Math.sin(roll) };
  const d = { x: -Math.sin(roll), y: Math.cos(roll) };
  return {
    roll,
    eyes: mid(a, b),
    u: (p) => p.x * e.x + p.y * e.y,
    v: (p) => p.x * d.x + p.y * d.y,
    point: (u, v) => ({ x: u * e.x + v * d.x, y: u * e.y + v * d.y }),
  };
}

/** Sideways shift of the face (fraction of the cell width) that counts as off-photo. */
export const OFF_CENTRE = 0.05;

/** Minimum gap kept above the crown, as a fraction of the cell height. */
export const CROWN_MARGIN = 0.04;

/**
 * Passport crop.
 *
 * @param {{w:number,h:number}} img photo size in px
 * @param {{w:number,h:number}} cell cell size in px
 * @param {{eyeL:{x,y}, eyeR:{x,y}, chin:{x,y}, crown:{x,y}}} m measured points (image px)
 * @param {object} rule faceRule(layout)
 * @returns {{crop, ideal, metrics, flags}} where metrics are in cell px after
 *   clamping: { headPx, eyeFromBottomPx, crownY, eyeY, chinY, pxPerImagePx,
 *   offCentrePx },
 *   and flags: { offPhoto, lowRes, headInRange, eyeInRange }
 */
export function passportCrop(img, cell, m, rule) {
  const f = faceFrame(m.eyeL, m.eyeR);
  const head = f.v(m.chin) - f.v(m.crown);
  if (!(head > 0)) throw new Error('crown must be above the chin');
  const s = rule.targetPx / head;

  // Eye line at the target height; lower it (within the allowed band) when
  // that would leave too little room above the crown.
  const eyeLo = cell.h - rule.eyeFromBottomPx[1];
  const eyeHi = cell.h - rule.eyeFromBottomPx[0];
  let eyeY = cell.h - rule.eyeTargetFromBottomPx;
  const crownY = eyeY - s * (f.v(f.eyes) - f.v(m.crown));
  const topMin = CROWN_MARGIN * cell.h;
  if (crownY < topMin) eyeY = Math.min(eyeHi, eyeY + (topMin - crownY));
  eyeY = Math.min(eyeHi, Math.max(eyeLo, eyeY));

  // Face midline: halfway between the eye midpoint and the chin, along the eye line.
  const cu = (f.u(f.eyes) + f.u(m.chin)) / 2;
  const cv = f.v(f.eyes) - (eyeY - cell.h / 2) / s;
  const c = f.point(cu, cv);
  const ideal = {
    cx: c.x / img.w,
    cy: c.y / img.h,
    scale: s / coverScale(img, cell),
    rotation: (-f.roll * 180) / Math.PI,
  };
  const crop = clampCrop(img, cell, ideal);
  const sFinal = coverScale(img, cell) * crop.scale;
  const at = (p) => imageToCell(img, cell, crop, p);
  const crown = at(m.crown);
  const chin = at(m.chin);
  const eyes = at(f.eyes);
  const midline = at(f.point(cu, f.v(f.eyes)));
  const metrics = {
    headPx: chin.y - crown.y,
    eyeFromBottomPx: cell.h - eyes.y,
    crownY: crown.y,
    eyeY: eyes.y,
    chinY: chin.y,
    pxPerImagePx: sFinal,
  };
  metrics.offCentrePx = midline.x - cell.w / 2;
  const headInRange = metrics.headPx >= rule.headPx[0] - 0.5 && metrics.headPx <= rule.headPx[1] + 0.5;
  const eyeInRange = metrics.eyeFromBottomPx >= rule.eyeFromBottomPx[0] - 0.5
    && metrics.eyeFromBottomPx <= rule.eyeFromBottomPx[1] + 0.5;
  const flags = {
    // The clamp had to zoom in (head larger than the target), pushed the eye
    // line out of its band, or moved the face sideways by more than
    // OFF_CENTRE of the cell width. Smaller nudges are harmless.
    offPhoto: Math.abs(crop.scale - ideal.scale) / ideal.scale > 0.005 || !eyeInRange
      || Math.abs(metrics.offCentrePx) > OFF_CENTRE * cell.w,
    lowRes: sFinal > 1 + 1e-9 || ideal.scale > MAX_SCALE,
    headInRange,
    eyeInRange,
  };
  return { crop, ideal, metrics, flags };
}

/**
 * Face-safe crop for non-passport layouts: the cover fit (scale 1, no
 * rotation) moved as little as possible from the centre so that every face
 * box (padded) stays inside the cell. `fits` is false when the faces span
 * more than the cell can show; the crop then centres on them.
 *
 * @param {{w,h}} img
 * @param {{w,h}} cell
 * @param {Array<{x0,y0,x1,y1}>} boxes face boxes in image px (crown to chin)
 * @param {number} [pad=0.1] padding around the union, as a fraction of the
 *   tallest box
 */
export function faceSafeCrop(img, cell, boxes, pad = 0.1) {
  const crop = { cx: 0.5, cy: 0.5, scale: 1, rotation: 0 };
  if (!boxes || !boxes.length) return { crop, fits: true };
  const tall = Math.max(...boxes.map((b) => b.y1 - b.y0));
  const p = pad * tall;
  const u = {
    x0: Math.max(0, Math.min(...boxes.map((b) => b.x0)) - p),
    y0: Math.max(0, Math.min(...boxes.map((b) => b.y0)) - p),
    x1: Math.min(img.w, Math.max(...boxes.map((b) => b.x1)) + p),
    y1: Math.min(img.h, Math.max(...boxes.map((b) => b.y1)) + p),
  };
  const cover = coverScale(img, cell);
  const sw = Math.min(img.w, cell.w / cover);
  const sh = Math.min(img.h, cell.h / cover);
  const axis = (len, win, a0, a1) => {
    const lo = Math.max(a1 - win / 2, win / 2);
    const hi = Math.min(a0 + win / 2, len - win / 2);
    if (lo <= hi + 1e-9) return { at: Math.min(hi, Math.max(lo, len / 2)), fits: true };
    const centre = (a0 + a1) / 2;
    return { at: Math.min(len - win / 2, Math.max(win / 2, centre)), fits: false };
  };
  const x = axis(img.w, sw, u.x0, u.x1);
  const y = axis(img.h, sh, u.y0, u.y1);
  return { crop: { ...crop, cx: x.at / img.w, cy: y.at / img.h }, fits: x.fits && y.fits };
}

/**
 * Crown estimate from face landmarks when the person mask is unavailable or
 * implausible: the crown sits `k` times the eye-to-chin distance above the
 * chin, measured perpendicular to the eye line.
 */
export const CROWN_FROM_EYE_CHIN = 2.1;

export function estimateCrown(eyeL, eyeR, chin, k = CROWN_FROM_EYE_CHIN) {
  const f = faceFrame(eyeL, eyeR);
  const eyeChin = f.v(chin) - f.v(f.eyes);
  return f.point(f.u(f.eyes), f.v(chin) - k * eyeChin);
}
