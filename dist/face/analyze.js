// On-device face analysis with the vendored MediaPipe Tasks Vision runtime.
//
// Loaded only when a passport layout or auto-crop needs it: the runtime
// (vendor/mediapipe/) and the two models (models/) are fetched from
// `assetBase`, i.e. the same origin as photosheet itself. Nothing is sent
// anywhere; the photo is only read.
//
// analyzePhoto() returns measurements in the photo's own pixel coordinates:
//   { faces: [{ eyeL, eyeR, chin, crown, crownEstimate, crownSource,
//               crownRatio, box, yaw, blink: { left, right } }],
//     background: { luma, std, n } | null, width, height }
// faces are sorted largest first and exclude tiny background faces.

import { estimateCrown, faceFrame } from './crop.js';

export const MEDIAPIPE = {
  bundle: 'vendor/mediapipe/vision_bundle.mjs',
  wasmLoader: 'vendor/mediapipe/wasm/vision_wasm_internal.js',
  wasmBinary: 'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  landmarker: 'models/face_landmarker.task',
  segmenter: 'models/selfie_segmenter.tflite',
};

/** Long edge of the copy the models see (coordinates are scaled back). */
export const ANALYSIS_EDGE = 1024;
/** A face smaller than this fraction of the largest face's height is ignored. */
export const MIN_FACE_FRACTION = 0.35;
/** Mask confidence at or above which a pixel belongs to the person. */
export const PERSON = 0.5;
/** Mask confidence below which a pixel is used as background. */
export const BACKGROUND = 0.1;

// Face mesh landmark indices (MediaPipe canonical face model, 478 points).
const LM = {
  chin: 152, forehead: 10, noseTip: 1, cheekL: 234, cheekR: 454,
  irisA: 468, irisB: 473, eyeA: [33, 133], eyeB: [362, 263],
};

const cache = new Map(); // assetBase -> Promise<{ landmarker, segmenter }>

/** Load (once per assetBase) the runtime and both models on the CPU delegate. */
export function loadFaceModels(assetBase) {
  if (!cache.has(assetBase)) {
    const url = (p) => new URL(p, assetBase).href;
    const p = (async () => {
      const vision = await import(url(MEDIAPIPE.bundle));
      const fileset = { wasmLoaderPath: url(MEDIAPIPE.wasmLoader), wasmBinaryPath: url(MEDIAPIPE.wasmBinary) };
      const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: url(MEDIAPIPE.landmarker), delegate: 'CPU' },
        runningMode: 'IMAGE',
        numFaces: 5,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
      const segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: url(MEDIAPIPE.segmenter), delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
      return { landmarker, segmenter };
    })();
    p.catch(() => cache.delete(assetBase));
    cache.set(assetBase, p);
  }
  return cache.get(assetBase);
}

/**
 * Analyse an upright ImageBitmap of size w x h.
 * @returns {Promise<object>} see the module comment
 */
export async function analyzePhoto(bitmap, w, h, assetBase) {
  const models = await loadFaceModels(assetBase);
  const k = Math.min(1, ANALYSIS_EDGE / Math.max(w, h));
  const aw = Math.max(1, Math.round(w * k));
  const ah = Math.max(1, Math.round(h * k));
  const small = k < 1
    ? await createImageBitmap(bitmap, { resizeWidth: aw, resizeHeight: ah, resizeQuality: 'high' })
    : bitmap;
  try {
    const canvas = new OffscreenCanvas(aw, ah);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.drawImage(small, 0, 0, aw, ah);
    const pixels = g.getImageData(0, 0, aw, ah).data;

    const lm = models.landmarker.detect(small);
    const seg = models.segmenter.segment(small);
    let mask = null;
    let mw = aw;
    let mh = ah;
    try {
      const m = seg.confidenceMasks && seg.confidenceMasks[0];
      if (m) {
        mw = m.width;
        mh = m.height;
        mask = Float32Array.from(m.getAsFloat32Array());
      }
    } finally {
      seg.close?.();
    }
    const maskAt = mask
      ? (x, y) => {
        const mx = Math.floor((x * mw) / aw);
        const my = Math.floor((y * mh) / ah);
        return mx < 0 || my < 0 || mx >= mw || my >= mh ? -1 : mask[my * mw + mx];
      }
      : null;

    let faces = (lm.faceLandmarks || []).map((pts, i) => measureFace(
      pts.map((p) => ({ x: p.x * aw, y: p.y * ah })),
      lm.faceBlendshapes?.[i],
      lm.facialTransformationMatrixes?.[i],
      maskAt, aw, ah,
    ));
    faces.sort((a, b) => (b.box.y1 - b.box.y0) - (a.box.y1 - a.box.y0));
    if (faces.length) {
      const big = faces[0].box.y1 - faces[0].box.y0;
      faces = faces.filter((f) => f.box.y1 - f.box.y0 >= MIN_FACE_FRACTION * big);
      // The whole-photo mask is coarse (the model works at 256 px), so find
      // the main face's crown again on a head-sized crop of the full photo.
      const refined = await headMask(models, bitmap, faces[0], k, w, h);
      if (refined) {
        const g = faces[0].geom;
        const fromMask = maskCrown(refined, g.frame, g.forehead, g.faceW, g.faceH, 0.5);
        if (fromMask && !fromMask.hitEdge) Object.assign(faces[0], chooseCrown(faces[0], fromMask));
      }
    }
    const background = faces.length === 1 && maskAt
      ? backgroundStats(faces[0], pixels, maskAt, aw, ah)
      : null;

    const up = (p) => ({ x: p.x / k, y: p.y / k });
    return {
      width: w,
      height: h,
      faces: faces.map(({ geom, ...f }) => ({
        ...f,
        eyeL: up(f.eyeL), eyeR: up(f.eyeR), chin: up(f.chin), crown: up(f.crown),
        crownEstimate: up(f.crownEstimate),
        box: { x0: f.box.x0 / k, y0: f.box.y0 / k, x1: f.box.x1 / k, y1: f.box.y1 / k },
      })),
      background,
    };
  } finally {
    if (small !== bitmap) small.close();
  }
}

function measureFace(pts, blend, matrix, maskAt, aw, ah) {
  const avg = (ids) => ({
    x: ids.reduce((s, i) => s + pts[i].x, 0) / ids.length,
    y: ids.reduce((s, i) => s + pts[i].y, 0) / ids.length,
  });
  const a = pts.length > LM.irisB ? pts[LM.irisA] : avg(LM.eyeA);
  const b = pts.length > LM.irisB ? pts[LM.irisB] : avg(LM.eyeB);
  const [eyeL, eyeR] = a.x <= b.x ? [a, b] : [b, a];
  const chin = pts[LM.chin];
  const forehead = pts[LM.forehead];
  const f = faceFrame(eyeL, eyeR);
  const crownEstimate = estimateCrown(eyeL, eyeR, chin);
  const faceW = Math.abs(f.u(pts[LM.cheekR]) - f.u(pts[LM.cheekL]));
  const fromMask = maskAt ? maskCrown(maskAt, f, forehead, faceW, f.v(chin) - f.v(forehead)) : null;

  const geom = { frame: f, forehead, faceW, faceH: f.v(chin) - f.v(forehead) };
  const { crown, crownSource, crownRatio } = chooseCrown({ eyeL, eyeR, chin, crownEstimate },
    fromMask && !fromMask.hitEdge ? fromMask : null);

  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
    y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  y0 = Math.min(y0, crown.y);

  const score = (name) => blend?.categories?.find((c) => c.categoryName === name)?.score ?? 0;
  return {
    eyeL, eyeR, chin, crown, crownEstimate, crownSource, crownRatio, geom,
    box: { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(aw, x1), y1: Math.min(ah, y1) },
    yaw: yawDegrees(matrix),
    roll: (f.roll * 180) / Math.PI,
    blink: { left: score('eyeBlinkLeft'), right: score('eyeBlinkRight') },
  };
}

/**
 * Pick the crown: the person-mask crown unless it sits well below the
 * landmark estimate (the mask missed light hair on a light background), in
 * which case the estimate. `crownRatio` = mask head height / estimated head
 * height; well above 1 suggests a hat or very full hair.
 */
function chooseCrown(face, fromMask) {
  const f = faceFrame(face.eyeL, face.eyeR);
  const headEst = f.v(face.chin) - f.v(face.crownEstimate);
  if (!fromMask) return { crown: face.crownEstimate, crownSource: 'estimate', crownRatio: 1 };
  const crownRatio = (f.v(face.chin) - f.v(fromMask.point)) / headEst;
  if (crownRatio < 0.8) return { crown: face.crownEstimate, crownSource: 'estimate', crownRatio };
  return { crown: fromMask.point, crownSource: 'mask', crownRatio };
}

/**
 * Person mask of a head-sized region of the full-resolution photo, as a
 * maskAt(x, y) function in analysis coordinates (-1 outside the region).
 * The region spans 1.7 estimated head heights square, from 0.45 of one
 * above the estimated crown.
 */
async function headMask(models, bitmap, face, k, w, h) {
  const f = faceFrame(face.eyeL, face.eyeR);
  const H = (f.v(face.chin) - f.v(face.crownEstimate)) / k;
  if (!(H > 0)) return null;
  const cx = (face.eyeL.x + face.eyeR.x) / 2 / k;
  const side = 1.7 * H;
  const x0 = Math.max(0, Math.round(cx - side / 2));
  const y0 = Math.max(0, Math.round(face.crownEstimate.y / k - 0.45 * H));
  const x1 = Math.min(w, Math.round(cx + side / 2));
  const y1 = Math.min(h, Math.round(y0 + side));
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw < 16 || rh < 16) return null;
  const r = Math.min(1, 512 / Math.max(rw, rh));
  const tw = Math.max(1, Math.round(rw * r));
  const th = Math.max(1, Math.round(rh * r));
  const crop = await createImageBitmap(bitmap, x0, y0, rw, rh, { resizeWidth: tw, resizeHeight: th, resizeQuality: 'high' });
  let mask;
  let mw;
  let mh;
  try {
    const seg = models.segmenter.segment(crop);
    try {
      const m = seg.confidenceMasks && seg.confidenceMasks[0];
      if (!m) return null;
      mw = m.width;
      mh = m.height;
      mask = Float32Array.from(m.getAsFloat32Array());
    } finally {
      seg.close?.();
    }
  } finally {
    crop.close();
  }
  return (x, y) => {
    // analysis px -> photo px -> region mask px
    const mx = Math.floor(((x / k - x0) * mw) / rw);
    const my = Math.floor(((y / k - y0) * mh) / rh);
    if (mx < 0 || my < 0 || mx >= mw || my >= mh) return -1;
    return mask[my * mw + mx];
  };
}

/**
 * Crown from the person mask: walk up from the forehead landmark,
 * perpendicular to the eye line, along several columns across the middle of
 * the face, and take the second-highest top of the person region (one stray
 * column is ignored). `hitEdge` means the head runs off the top of the photo.
 */
function maskCrown(maskAt, f, forehead, faceW, faceH, step = 1) {
  if (maskAt(forehead.x, forehead.y) < PERSON) return null;
  const tops = [];
  const maxSteps = Math.ceil(faceH * 1.2);
  for (let t = -0.25; t <= 0.2501; t += 0.05) {
    const u = f.u(forehead) + t * faceW;
    const v0 = f.v(forehead);
    let top = -1;
    let gap = 0;
    let hitEdge = false;
    for (let s = 0; s <= maxSteps; s += step) {
      const p = f.point(u, v0 - s);
      const m = maskAt(p.x, p.y);
      if (m < 0) { hitEdge = top >= s - step - 1e-9; break; }
      if (m >= PERSON) { top = s; gap = 0; } else if ((gap += step) > 4) break;
    }
    if (top >= 0) tops.push({ s: top, hitEdge });
  }
  if (tops.length < 3) return null;
  tops.sort((a, b) => b.s - a.s);
  const pick = tops[1];
  return { point: f.point(f.u(forehead), f.v(forehead) - pick.s), hitEdge: tops[0].hitEdge || pick.hitEdge };
}

/**
 * Luma statistics of confident background pixels in the region a passport
 * crop of this face would show (about 0.85 head heights either side of the
 * midline, from just above the crown to half a head below the chin).
 */
function backgroundStats(face, pixels, maskAt, aw, ah) {
  const f = faceFrame(face.eyeL, face.eyeR);
  const head = f.v(face.chin) - f.v(face.crown);
  const cu = (f.u(f.eyes) + f.u(face.chin)) / 2;
  const v0 = f.v(face.crown) - 0.16 * head;
  const v1 = f.v(face.chin) + 0.52 * head;
  const half = 0.84 * head;
  let n = 0;
  let sum = 0;
  let sum2 = 0;
  const step = Math.max(1, Math.round(Math.max(aw, ah) / 256));
  for (let y = 0; y < ah; y += step) {
    for (let x = 0; x < aw; x += step) {
      const p = { x, y };
      const u = f.u(p);
      const v = f.v(p);
      if (u < cu - half || u > cu + half || v < v0 || v > v1) continue;
      if (maskAt(x, y) >= BACKGROUND) continue;
      const o = (y * aw + x) * 4;
      const l = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
      n += 1;
      sum += l;
      sum2 += l * l;
    }
  }
  if (!n) return { luma: 0, std: 0, n: 0 };
  const luma = sum / n;
  return { luma, std: Math.sqrt(Math.max(0, sum2 / n - luma * luma)), n };
}

/** Head yaw in degrees from the facial transformation matrix (column-major 4x4). */
function yawDegrees(matrix) {
  const d = matrix && matrix.data;
  if (!d || d.length < 11) return 0;
  return (Math.atan2(d[8], d[10]) * 180) / Math.PI;
}
