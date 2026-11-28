// Turn a face analysis and a crop result into user-facing warnings. Pure:
// thresholds are exported so tests and docs can cite them.

export const THRESHOLDS = Object.freeze({
  // eye-blink blendshape score (0..1) above which an eye counts as closed
  blink: 0.5,
  // absolute head yaw in degrees above which the head counts as turned
  yawDeg: 15,
  // mean background luma (0..255) below which a "white" background is grey
  whiteLuma: 205,
  // mean background luma below which a "light" background is too dark
  lightLuma: 150,
  // background luma standard deviation above which it is not plain (a plain
  // studio backdrop with a lighting falloff measured about 19)
  unevenStd: 30,
  // person-mask crown higher than this multiple of the landmark estimate
  // (measured as head height) suggests a hat or very full hair
  crownHigh: 1.3,
});

export const MESSAGES = Object.freeze({
  'face-unavailable': 'Face detection could not run here, so the photo is centre-cropped. Move and zoom it by hand.',
  'no-face': 'No face found, so the photo is centre-cropped. Move and zoom it by hand.',
  'several-faces': 'More than one face found, so the photo is centre-cropped. A passport photo must show one person.',
  'background-grey': 'The background looks grey or dark. US passport photos need a plain white or off-white background.',
  'background-dark': 'The background looks dark. Use a plain, light background.',
  'background-uneven': 'The background is not plain (shadows, patterns or objects behind you).',
  'eyes-closed': 'Eyes look closed. Both eyes must be open.',
  'head-turned': 'The head looks turned. Face the camera directly.',
  'low-resolution': 'This photo has fewer pixels than the printed photo needs and may print blurry.',
  'crop-off-photo': 'There is not enough photo around the head to place it correctly. Use a photo with more space around the head.',
  'crown-uncertain': 'The top of the head is unclear (a hat or very full hair?). Check the top guide line.',
  'faces-dont-fit': 'The faces do not all fit in this cell.',
});

const w = (code) => ({ code, message: MESSAGES[code] });

/**
 * Warnings for a passport cell.
 * @param {object|null} analysis output of analyzePhoto (null: models failed)
 * @param {object|null} result output of passportCrop for the main face (null
 *   when the photo fell back to a centre crop)
 * @param {object} rule faceRule(layout)
 */
export function passportWarnings(analysis, result, rule) {
  if (!analysis) return [w('face-unavailable')];
  const faces = analysis.faces || [];
  if (faces.length === 0) return [w('no-face')];
  if (faces.length > 1) return [w('several-faces')];
  const out = [];
  const face = faces[0];
  const bg = analysis.background;
  if (bg && bg.n > 0) {
    if (rule.background === 'white') {
      if (bg.luma < THRESHOLDS.whiteLuma) out.push(w('background-grey'));
    } else if (bg.luma < THRESHOLDS.lightLuma) {
      out.push(w('background-dark'));
    }
    if (bg.std > THRESHOLDS.unevenStd) out.push(w('background-uneven'));
  }
  if (face.blink && Math.max(face.blink.left, face.blink.right) > THRESHOLDS.blink) out.push(w('eyes-closed'));
  if (Math.abs(face.yaw || 0) > THRESHOLDS.yawDeg) out.push(w('head-turned'));
  if (face.crownRatio > THRESHOLDS.crownHigh) out.push(w('crown-uncertain'));
  if (result) {
    if (result.flags.offPhoto) out.push(w('crop-off-photo'));
    if (result.flags.lowRes) out.push(w('low-resolution'));
  }
  return out;
}

/** Warnings for the auto-crop of a non-passport cell. */
export function autoCropWarnings(analysis, fits) {
  if (!analysis) return [w('face-unavailable')];
  if (!analysis.faces.length) return [w('no-face')];
  return fits ? [] : [w('faces-dont-fit')];
}
