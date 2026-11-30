// Sheet and layout definitions, and the pure cell math that places copies of
// a photo on a sheet at 300 DPI. Nothing in this module touches the DOM, so it
// runs unchanged under `node --test`.

export const DPI = 300;

const MM = 1 / 25.4;

/** Physical print sheets. `css` is the CSS page size used by the print view. */
export const SHEETS = [
  { id: '4x6', label: '4 × 6 in', widthIn: 4, heightIn: 6, css: ['4in', '6in'] },
  { id: '5x7', label: '5 × 7 in', widthIn: 5, heightIn: 7, css: ['5in', '7in'] },
  { id: 'letter', label: 'US Letter', widthIn: 8.5, heightIn: 11, css: ['8.5in', '11in'] },
  { id: 'a4', label: 'A4', widthIn: 210 * MM, heightIn: 297 * MM, css: ['210mm', '297mm'] },
];

/**
 * Layouts. `cellIn` is the physical size of one cut-out piece.
 * - fill 'max': pack as many cells as fit, centred.
 * - fill 'grid': rows × columns chosen by the user, cells share the sheet.
 * - fill 'border': one cell sized to the photo's aspect inside a white border.
 * `frames` splits each cell into photo-booth frames (strips).
 */
export const LAYOUTS = [
  {
    // US Department of State: head 1-1 3/8 in chin to top of head, eyes
    // 1 1/8-1 3/8 in from the bottom, white or off-white background.
    id: 'passport-us', label: 'US passport 2 × 2 in', cellIn: [2, 2], fill: 'max',
    face: {
      headIn: [1, 1.375], target: 1.1875, eyeFromBottomIn: [1.125, 1.375], eyeTargetIn: 1.25,
      background: 'white',
    },
  },
  {
    // UK HMPO photo standards (printed): head 29-34 mm crown to chin, eyes in
    // the band 40-70 % from the top, any plain light background (light grey
    // allowed). See docs/notes/face-crop.md.
    id: 'passport-35x45', label: 'Passport 35 × 45 mm', cellIn: [35 * MM, 45 * MM], fill: 'max',
    face: {
      headIn: [29 * MM, 34 * MM], target: 31.5 * MM, eyeFromBottomIn: [13.5 * MM, 27 * MM],
      eyeTargetIn: 24.75 * MM, background: 'light',
    },
  },
  { id: 'wallet-2x3', label: 'Wallet 2 × 3 in', cellIn: [2, 3], fill: 'max' },
  { id: 'wallet-2.5x3.5', label: 'Wallet 2.5 × 3.5 in', cellIn: [2.5, 3.5], fill: 'max' },
  { id: 'photocard-55x85', label: 'Photocard 55 × 85 mm', cellIn: [55 * MM, 85 * MM], fill: 'max' },
  {
    id: 'strip-2x6', label: 'Photo strip 2 × 6 in', cellIn: [2, 6], fill: 'max',
    frames: { count: 4, padIn: 0.1, gapIn: 1 / 15 },
  },
  { id: 'grid', label: 'Grid (rows × columns)', fill: 'grid' },
  { id: 'contact', label: 'Contact sheet', fill: 'contact' },
  { id: 'poster-mosaic', label: 'Poster mosaic (4 × 6 tiles)', fill: 'mosaic' },
  { id: 'border', label: 'Whole photo with border', fill: 'border', borderIn: 0.25 },
];

export const ORIENTATIONS = ['portrait', 'landscape'];

export const px = (inches) => Math.round(inches * DPI);

export function getSheet(id) {
  const sheet = SHEETS.find((s) => s.id === id);
  if (!sheet) throw new Error(`photosheet: unknown sheet "${id}"`);
  return sheet;
}

export function getLayout(id) {
  const layout = LAYOUTS.find((l) => l.id === id);
  if (!layout) throw new Error(`photosheet: unknown layout "${id}"`);
  return layout;
}

/** Sheet size in px at 300 DPI for an orientation; landscape puts the long edge horizontal. */
export function sheetPx(sheet, orientation = 'portrait') {
  const s = typeof sheet === 'string' ? getSheet(sheet) : sheet;
  const short = px(Math.min(s.widthIn, s.heightIn));
  const long = px(Math.max(s.widthIn, s.heightIn));
  return orientation === 'landscape' ? { w: long, h: short } : { w: short, h: long };
}

/** CSS `@page` size and the image's physical width/height for the print view. */
export function printSize(sheet, orientation = 'portrait') {
  const s = typeof sheet === 'string' ? getSheet(sheet) : sheet;
  const [a, b] = s.css;
  return orientation === 'landscape'
    ? { width: b, height: a, page: `${b} ${a}` }
    : { width: a, height: b, page: `${a} ${b}` };
}

/**
 * Compute the cells of a sheet in px at 300 DPI.
 *
 * Returns `{ width, height, cells }`; each cell is
 * `{ x, y, w, h, photoIndex, cut }` where `cut` is the rectangle the cut lines
 * outline (the cell itself, or the whole strip for strip frames).
 *
 * options: `rows`, `cols` (grid), `aspect` (border: photo width / height),
 * `photoCount` (photos are assigned to cells round-robin).
 */
export function computeCells(sheet, layout, orientation = 'portrait', options = {}) {
  const lay = typeof layout === 'string' ? getLayout(layout) : layout;
  const { w: W, h: H } = sheetPx(sheet, orientation);
  const photoCount = Math.max(1, options.photoCount || 1);
  const rects = [];

  if (lay.fill === 'grid' || lay.fill === 'contact') {
    const rows = clampInt(lay.fill === 'contact' ? options.contactRows ?? options.rows : options.rows,
      1, 12, lay.fill === 'contact' ? 4 : 2);
    const cols = clampInt(lay.fill === 'contact' ? options.contactCols ?? options.cols : options.cols,
      1, 12, lay.fill === 'contact' ? 4 : 2);
    const cw = Math.floor(W / cols);
    const ch = Math.floor(H / rows);
    rects.push(...packGrid(W, H, cw, ch, cols, rows));
  } else if (lay.fill === 'border') {
    const b = px(lay.borderIn);
    const iw = W - 2 * b;
    const ih = H - 2 * b;
    const aspect = options.aspect > 0 ? options.aspect : iw / ih;
    let cw = iw;
    let ch = Math.round(iw / aspect);
    if (ch > ih) {
      ch = ih;
      cw = Math.round(ih * aspect);
    }
    rects.push({ x: Math.floor((W - cw) / 2), y: Math.floor((H - ch) / 2), w: cw, h: ch });
  } else if (lay.fill === 'mosaic') {
    rects.push({ x: 0, y: 0, w: W, h: H });
  } else {
    const cw = px(lay.cellIn[0]);
    const ch = px(lay.cellIn[1]);
    const cols = Math.floor(W / cw);
    const rows = Math.floor(H / ch);
    rects.push(...packGrid(W, H, cw, ch, cols, rows));
  }

  const cells = [];
  let n = 0;
  for (const r of rects) {
    const cut = { x: r.x, y: r.y, w: r.w, h: r.h };
    if (lay.fill === 'contact') {
      const photoIndex = (options.photoStart || 0) + n;
      if (options.photoCount > 0 && photoIndex >= options.photoCount) break;
      const captionH = options.captions ? Math.min(px(0.28), Math.floor(r.h / 4)) : 0;
      cells.push({ ...r, h: r.h - captionH, photoIndex, cut,
        caption: captionH ? String(options.names?.[photoIndex] || `Photo ${photoIndex + 1}`) : null,
        captionH });
      n += 1;
      continue;
    }
    if (lay.frames) {
      for (const f of frameRects(r, lay.frames)) {
        cells.push({ ...f, photoIndex: n % photoCount, cut });
        n += 1;
      }
    } else {
      cells.push({ ...cut, photoIndex: n % photoCount, cut });
      n += 1;
    }
  }
  return { width: W, height: H, cells };
}

function clampInt(v, lo, hi, dflt) {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
}

function packGrid(W, H, cw, ch, cols, rows) {
  const out = [];
  if (cols < 1 || rows < 1) return out;
  const x0 = Math.floor((W - cols * cw) / 2);
  const y0 = Math.floor((H - rows * ch) / 2);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      out.push({ x: x0 + c * cw, y: y0 + r * ch, w: cw, h: ch });
    }
  }
  return out;
}

/** Split a strip into `count` frames stacked vertically with padding and gaps. */
export function frameRects(rect, { count, padIn, gapIn }) {
  const pad = px(padIn);
  const gap = px(gapIn);
  const fw = rect.w - 2 * pad;
  const fh = Math.floor((rect.h - 2 * pad - (count - 1) * gap) / count);
  const used = count * fh + (count - 1) * gap;
  const top = rect.y + Math.floor((rect.h - used) / 2);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    out.push({ x: rect.x + pad, y: top + i * (fh + gap), w: fw, h: fh });
  }
  return out;
}

/**
 * 1-px cut-line rectangles for a set of cells. Each distinct cut rectangle is
 * outlined; where two rectangles abut, the shared edge is drawn once (on the
 * first pixel of the right/lower rectangle) so interior lines stay 1 px wide.
 */
export function cutLines(cells) {
  const seen = new Set();
  const rects = [];
  for (const c of cells) {
    const k = `${c.cut.x},${c.cut.y},${c.cut.w},${c.cut.h}`;
    if (!seen.has(k)) {
      seen.add(k);
      rects.push(c.cut);
    }
  }
  const lines = [];
  const key = new Set();
  const add = (l) => {
    const k = `${l.x},${l.y},${l.w},${l.h}`;
    if (!key.has(k)) {
      key.add(k);
      lines.push(l);
    }
  };
  for (const r of rects) {
    const hasRight = rects.some((o) => o.x === r.x + r.w && o.y < r.y + r.h && o.y + o.h > r.y);
    const hasBelow = rects.some((o) => o.y === r.y + r.h && o.x < r.x + r.w && o.x + o.w > r.x);
    add({ x: r.x, y: r.y, w: 1, h: r.h });
    add({ x: r.x, y: r.y, w: r.w, h: 1 });
    if (!hasRight) add({ x: r.x + r.w - 1, y: r.y, w: 1, h: r.h });
    if (!hasBelow) add({ x: r.x, y: r.y + r.h - 1, w: r.w, h: 1 });
  }
  return lines;
}
