// photosheet: lay copies of photos out on print sheets at exact sizes.
//
//   import { mount } from './photosheet.js';
//   const app = mount(element, { layout, sheet, orientation, cutLines, rows, cols,
//                                contactRows, contactCols, captions,
//                                mosaicRows, mosaicCols, autoCrop, guides,
//                                assetBase, persist });
//
// Photos stay in memory on this device; only layout preferences are stored.
// Face detection (passport layouts, or auto-crop) runs on this device with the
// vendored MediaPipe runtime and models, loaded from assetBase on first use.

import { computeCells, getLayout, getSheet, LAYOUTS, SHEETS } from './layouts.js';
import { clampCrop, defaultCrop, imageToCell, panCrop, zoomCrop } from './geometry.js';
import { analyzePhoto } from './face/analyze.js';
import { faceRule, faceSafeCrop, passportCrop } from './face/crop.js';
import { autoCropWarnings, passportWarnings } from './face/warnings.js';
import { loadImage } from './load.js';
import { drawSheet, exportJpeg } from './render.js';
import { buildUI } from './ui/controls.js';
import { createPanZoom } from './ui/panzoom.js';
import { printSheet } from './ui/print.js';

export const VERSION = '0.3.0';
export { LAYOUTS, SHEETS };

export const DEFAULTS = Object.freeze({
  layout: 'passport-us',
  sheet: '4x6',
  orientation: 'portrait',
  cutLines: true,
  rows: 2,
  cols: 2,
  contactRows: 4,
  contactCols: 4,
  captions: false,
  mosaicRows: 2,
  mosaicCols: 2,
  autoCrop: false,
  guides: true,
});

const PREF_KEYS = Object.keys(DEFAULTS);
const PREFS_STORAGE_KEY = 'photosheet:prefs';

function readPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem(PREFS_STORAGE_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return Object.fromEntries(PREF_KEYS.filter((k) => k in obj).map((k) => [k, obj[k]]));
  } catch {
    return {};
  }
}

function writePrefs(state) {
  try {
    const prefs = Object.fromEntries(PREF_KEYS.map((k) => [k, state[k]]));
    globalThis.localStorage?.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // storage blocked: preferences simply are not remembered
  }
}

function sanitize(opts) {
  const out = {};
  if (opts.layout !== undefined) out.layout = getLayout(opts.layout).id;
  if (opts.sheet !== undefined) out.sheet = getSheet(opts.sheet).id;
  if (opts.orientation !== undefined) {
    if (opts.orientation !== 'portrait' && opts.orientation !== 'landscape') {
      throw new Error(`photosheet: orientation must be "portrait" or "landscape"`);
    }
    out.orientation = opts.orientation;
  }
  if (opts.cutLines !== undefined) out.cutLines = Boolean(opts.cutLines);
  if (opts.autoCrop !== undefined) out.autoCrop = Boolean(opts.autoCrop);
  if (opts.guides !== undefined) out.guides = Boolean(opts.guides);
  if (opts.captions !== undefined) out.captions = Boolean(opts.captions);
  for (const k of ['rows', 'cols', 'contactRows', 'contactCols', 'mosaicRows', 'mosaicCols']) {
    if (opts[k] !== undefined) {
      const n = Number.parseInt(opts[k], 10);
      if (Number.isFinite(n)) out[k] = Math.min(k.startsWith('mosaic') ? 6 : 12, Math.max(1, n));
    }
  }
  return out;
}

function defaultAssetBase() {
  return new URL('./', import.meta.url).href;
}

/**
 * Mount photosheet into `element`.
 *
 * @param {HTMLElement} element container; photosheet owns its contents
 * @param {object} [options]
 * @param {string} [options.layout='passport-us'] layout id (see LAYOUTS)
 * @param {string} [options.sheet='4x6'] sheet id: '4x6' | '5x7' | 'letter' | 'a4'
 * @param {'portrait'|'landscape'} [options.orientation='portrait']
 * @param {boolean} [options.cutLines=true] draw 1 px #bbb cut lines
 * @param {number} [options.rows=2] rows for the 'grid' layout (1..12)
 * @param {number} [options.cols=2] columns for the 'grid' layout (1..12)
 * @param {number} [options.contactRows=4] contact sheet rows (1..12)
 * @param {number} [options.contactCols=4] contact sheet columns (1..12)
 * @param {boolean} [options.captions=false] filename captions on contact sheets
 * @param {number} [options.mosaicRows=2] poster mosaic tile rows (1..6)
 * @param {number} [options.mosaicCols=2] poster mosaic tile columns (1..6)
 * @param {boolean} [options.autoCrop=false] on non-passport layouts, find
 *   faces and keep them all inside the cell instead of centre-cropping
 *   (passport layouts always place the face by the layout's rule)
 * @param {boolean} [options.guides=true] show crown, eye and chin guide lines
 *   over passport cells in the preview (never in the export)
 * @param {string} [options.assetBase] URL of the directory holding vendor/
 *   and models/ (default: the directory of this module)
 * @param {boolean} [options.persist=true] remember layout preferences in localStorage
 */
export function mount(element, options = {}) {
  if (!element || element.nodeType !== 1) throw new Error('photosheet: mount() needs an element');
  const persist = options.persist !== false;
  const assetBase = new URL(options.assetBase || defaultAssetBase(), document.baseURI).href;
  const state = {
    ...DEFAULTS,
    ...(persist ? sanitize(readPrefs()) : {}),
    ...sanitize(options),
    photos: [], // { bitmap, w, h, name, crop, analysis, reset, result, warnings }
    model: null,
    pages: [],
    page: 0,
    busy: false,
  };

  const ui = buildUI(element);
  const ctx = ui.canvas.getContext('2d');
  let frame = 0;
  let destroyed = false;
  let loadSeq = 0;
  let fitError = false;

  const pz = createPanZoom(ui.cells, {
    isEmpty: () => state.photos.length === 0,
    onEmptyActivate: () => ui.fileInput.click(),
    scale: () => state.model.width / (ui.canvas.getBoundingClientRect().width || 1),
    onPan(cell, dx, dy) {
      const p = state.photos[cell.photoIndex];
      if (!p) return;
      const target = cropCell(cell);
      const mx = state.layout === 'poster-mosaic' ? state.mosaicCols : 1;
      const my = state.layout === 'poster-mosaic' ? state.mosaicRows : 1;
      p.crop = panCrop(p, target, p.crop, dx * mx, dy * my);
      p.touched = true;
      schedule();
    },
    onZoom(cell, factor) {
      const p = state.photos[cell.photoIndex];
      if (!p) return;
      p.crop = zoomCrop(p, cropCell(cell), p.crop, factor);
      p.touched = true;
      schedule();
    },
    onReset(cell) {
      const p = state.photos[cell.photoIndex];
      if (!p) return;
      p.crop = p.reset || defaultCrop();
      schedule();
    },
  });

  function setStatus(text, isError = false) {
    ui.status.textContent = text;
    ui.status.classList.toggle('ps-error', isError);
  }

  function cropCell(cell) {
    return state.layout === 'poster-mosaic'
      ? { w: cell.w * state.mosaicCols, h: cell.h * state.mosaicRows }
      : cell;
  }

  function buildPages() {
    if (state.layout === 'contact') {
      const perPage = state.contactRows * state.contactCols;
      const count = Math.max(1, Math.ceil(state.photos.length / perPage));
      return Array.from({ length: count }, (_, page) => computeCells(state.sheet, 'contact', state.orientation, {
        contactRows: state.contactRows, contactCols: state.contactCols,
        captions: state.captions, photoCount: state.photos.length,
        photoStart: page * perPage,
        names: state.photos.map((p) => p.caption),
      }));
    }
    if (state.layout === 'poster-mosaic') {
      const pages = [];
      for (let row = 0; row < state.mosaicRows; row += 1) {
        for (let col = 0; col < state.mosaicCols; col += 1) {
          const model = computeCells('4x6', 'poster-mosaic', 'portrait');
          model.mosaic = { row, col, rows: state.mosaicRows, cols: state.mosaicCols };
          pages.push(model);
        }
      }
      return pages;
    }
    const first = state.photos[0];
    return [computeCells(state.sheet, state.layout, state.orientation, {
      rows: state.rows, cols: state.cols,
      aspect: first ? first.w / first.h : undefined,
      photoCount: state.photos.length,
    })];
  }

  function relayout() {
    if (state.layout === 'poster-mosaic') {
      state.sheet = '4x6';
      state.orientation = 'portrait';
    }
    state.pages = buildPages();
    state.page = Math.min(state.page, state.pages.length - 1);
    state.model = state.pages[state.page];
    ui.canvas.width = state.model.width;
    ui.canvas.height = state.model.height;
    // keep each crop valid for the (possibly new) cell size
    for (const cell of state.model.cells) {
      const p = state.photos[cell.photoIndex];
      if (p) p.crop = clampCrop(p, cropCell(cell), p.crop);
    }
    applyFaces();
    pz.setSheet(state.model, state.photos.length);
    syncControls();
    fit();
    renderNow();
    if (state.model.cells.length === 0) {
      fitError = true;
      setStatus(`${getLayout(state.layout).label} does not fit a ${state.orientation} ${getSheet(state.sheet).label} sheet; try the other orientation or a larger sheet.`, true);
    } else if (fitError) {
      fitError = false;
      setStatus(state.photos.length ? '' : 'Choose a photo, or drop one here, to start.');
    }
    ensureAnalysis();
  }

  // --- faces ----------------------------------------------------------------
  // 'passport': place the face by the layout's rule; 'auto': keep every face
  // inside the cell; null: plain centre crop (no models are loaded).
  function faceMode() {
    const lay = getLayout(state.layout);
    if (lay.face) return 'passport';
    if (state.autoCrop && lay.fill !== 'border' && lay.fill !== 'mosaic') return 'auto';
    return null;
  }

  // Analyse photos that have not been analysed yet, one at a time, then place
  // them. Runs in the background; the sheet stays usable meanwhile.
  let analysing = false;
  async function ensureAnalysis() {
    if (analysing || destroyed || !faceMode()) return;
    const todo = state.photos.filter((p) => p.analysis === undefined);
    if (!todo.length) return;
    analysing = true;
    element.dataset.face = 'pending';
    showWarnings();
    for (const p of todo) {
      if (destroyed || !state.photos.includes(p)) continue;
      try {
        p.analysis = await analyzePhoto(p.bitmap, p.w, p.h, assetBase);
      } catch (err) {
        if (destroyed || !state.photos.includes(p)) continue;
        console.warn('photosheet: face detection unavailable:', err);
        p.analysis = null;
      }
    }
    analysing = false;
    if (destroyed) return;
    applyFaces();
    renderNow();
    ensureAnalysis(); // photos that arrived while this batch ran
  }

  // Compute the face crop and warnings of every analysed photo for the current
  // layout and cell size. A photo keeps its (possibly hand-adjusted) crop until
  // the layout or cell size changes.
  function applyFaces() {
    const mode = faceMode();
    const cell = state.model && state.model.cells[0];
    let pending = false;
    for (const p of state.photos) {
      if (!mode || !cell) {
        if (p.autoKey) p.crop = cell ? clampCrop(p, cell, defaultCrop()) : defaultCrop();
        p.autoKey = null;
        p.reset = null;
        p.result = null;
        p.warnings = [];
        continue;
      }
      if (p.analysis === undefined) {
        pending = true;
        continue;
      }
      const key = `${mode}:${state.layout}:${cell.w}x${cell.h}`;
      if (p.autoKey === key) continue;
      const a = p.analysis;
      let crop = defaultCrop();
      let result = null;
      if (mode === 'passport') {
        const rule = faceRule(getLayout(state.layout));
        if (a && a.faces.length === 1) {
          result = passportCrop(p, cell, a.faces[0], rule);
          crop = result.crop;
        }
        p.warnings = passportWarnings(a, result, rule);
      } else {
        const r = faceSafeCrop(p, cell, a ? a.faces.map((f) => f.box) : []);
        crop = r.crop;
        p.warnings = autoCropWarnings(a, r.fits);
      }
      // A first placement that arrives after the user already moved the photo
      // by hand does not override them; Reset crop applies it.
      const first = p.autoKey === undefined;
      p.autoKey = key;
      p.result = result;
      p.reset = clampCrop(p, cell, crop);
      if (!(first && p.touched)) p.crop = p.reset;
      p.touched = false;
    }
    element.dataset.face = !mode || !state.photos.length ? 'off' : pending ? 'pending' : 'done';
    showWarnings();
  }

  function showWarnings() {
    const items = [];
    const many = state.photos.length > 1;
    if (element.dataset.face === 'pending') {
      items.push(Object.assign(document.createElement('li'), {
        className: 'ps-face-busy', textContent: 'Finding the face…',
      }));
    }
    for (const p of state.photos) {
      for (const wn of p.warnings || []) {
        const li = document.createElement('li');
        li.dataset.code = wn.code;
        li.textContent = many ? `${p.name}: ${wn.message}` : wn.message;
        items.push(li);
      }
    }
    ui.warnings.replaceChildren(...items);
    ui.warnings.hidden = items.length === 0;
  }

  // Crown, eye and chin lines of the detected face, where the current crop
  // puts them, plus the layout's allowed eye band. Preview only.
  function drawGuides() {
    const lay = getLayout(state.layout);
    const rule = faceRule(lay);
    if (!rule || !state.guides || !state.photos.length) {
      ui.guides.replaceChildren();
      return;
    }
    const W = state.model.width;
    const H = state.model.height;
    const pct = (v, of) => `${(v / of) * 100}%`;
    const line = (cls, cell, y0, y1 = y0) => {
      const d = document.createElement('div');
      d.className = `ps-guide ${cls}`;
      d.style.left = pct(cell.x, W);
      d.style.width = pct(cell.w, W);
      d.style.top = pct(cell.y + Math.min(y0, y1), H);
      if (y1 !== y0) d.style.height = pct(Math.abs(y1 - y0), H);
      d.dataset.y = String(Math.round(Math.min(y0, y1)));
      return d;
    };
    const out = [];
    for (const cell of state.model.cells) {
      const p = state.photos[cell.photoIndex];
      if (!p) continue;
      out.push(line('ps-guide-eyeband', cell,
        cell.h - rule.eyeFromBottomPx[1], cell.h - rule.eyeFromBottomPx[0]));
      const face = p.analysis && p.analysis.faces.length === 1 ? p.analysis.faces[0] : null;
      if (!face) continue;
      const eyes = { x: (face.eyeL.x + face.eyeR.x) / 2, y: (face.eyeL.y + face.eyeR.y) / 2 };
      for (const [cls, pt] of [['ps-guide-crown', face.crown], ['ps-guide-eye', eyes], ['ps-guide-chin', face.chin]]) {
        const y = imageToCell(p, cell, p.crop, pt).y;
        if (y >= 0 && y <= cell.h) out.push(line(cls, cell, y));
      }
    }
    ui.guides.replaceChildren(...out);
  }

  function syncControls() {
    ui.layout.value = state.layout;
    ui.sheet.value = state.sheet;
    ui.orientation.value = state.orientation;
    ui.sheet.disabled = state.layout === 'poster-mosaic';
    ui.orientation.disabled = state.layout === 'poster-mosaic';
    ui.cutLines.checked = state.cutLines && state.layout !== 'poster-mosaic';
    ui.cutLines.disabled = state.layout === 'poster-mosaic';
    ui.autoCrop.checked = state.autoCrop;
    ui.guidesToggle.checked = state.guides;
    ui.captions.checked = state.captions;
    ui.contactRows.value = String(state.contactRows);
    ui.contactCols.value = String(state.contactCols);
    ui.mosaicRows.value = String(state.mosaicRows);
    ui.mosaicCols.value = String(state.mosaicCols);
    const lay = getLayout(state.layout);
    ui.autoCropField.hidden = Boolean(lay.face) || lay.fill === 'border' || lay.fill === 'mosaic';
    ui.guidesField.hidden = !lay.face;
    ui.rows.value = String(state.rows);
    ui.cols.value = String(state.cols);
    const grid = state.layout === 'grid';
    ui.rowsField.hidden = !grid;
    ui.colsField.hidden = !grid;
    const contact = state.layout === 'contact';
    const mosaic = state.layout === 'poster-mosaic';
    ui.contactRowsField.hidden = !contact;
    ui.contactColsField.hidden = !contact;
    ui.captionsField.hidden = !contact;
    ui.mosaicRowsField.hidden = !mosaic;
    ui.mosaicColsField.hidden = !mosaic;
    ui.pageField.hidden = !(contact || mosaic) || state.pages.length < 2;
    ui.page.replaceChildren(...state.pages.map((_, i) => {
      const option = document.createElement('option');
      option.value = String(i);
      option.textContent = mosaic
        ? `Tile ${i + 1} (row ${Math.floor(i / state.mosaicCols) + 1}, column ${i % state.mosaicCols + 1})`
        : `Page ${i + 1} of ${state.pages.length}`;
      return option;
    }));
    ui.page.value = String(state.page);
    const has = state.photos.length > 0 && state.model && state.model.cells.length > 0;
    ui.download.disabled = !has || state.busy;
    ui.downloadAll.hidden = state.pages.length < 2;
    ui.downloadAll.disabled = !has || state.busy;
    ui.print.disabled = !has || state.busy;
    ui.share.disabled = !has || state.busy;
    ui.reset.disabled = !has;
    element.classList.toggle('ps-empty', state.photos.length === 0);
    element.dataset.photos = String(state.photos.length);
    element.dataset.cells = String(state.model ? state.model.cells.length : 0);
    element.dataset.pages = String(state.pages.length);
  }

  // Size the preview to the stage: the 300-DPI canvas scaled down by CSS.
  function fit() {
    if (!state.model) return;
    const stageW = ui.stage.clientWidth - 24;
    const maxH = Math.max(240, (globalThis.innerHeight || 800) * 0.7);
    const k = Math.min(stageW / state.model.width, maxH / state.model.height, 1);
    if (!(k > 0)) return;
    ui.sheetBox.style.width = `${Math.floor(state.model.width * k)}px`;
    ui.sheetBox.style.height = `${Math.floor(state.model.height * k)}px`;
  }

  function renderNow() {
    cancelAnimationFrame(frame);
    frame = 0;
    drawSheet(ctx, state.model, state.photos,
      { cutLines: state.cutLines && state.layout !== 'poster-mosaic' });
    drawGuides();
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderNow(); });
  }

  function update(opts, { save = true } = {}) {
    if (['layout', 'sheet', 'orientation', 'contactRows', 'contactCols', 'mosaicRows', 'mosaicCols']
      .some((key) => opts[key] !== undefined && opts[key] !== state[key])) state.page = 0;
    Object.assign(state, sanitize(opts));
    if (state.layout === 'poster-mosaic') {
      state.sheet = '4x6';
      state.orientation = 'portrait';
    }
    if (persist && save) writePrefs(state);
    relayout();
    if (state.layout === 'poster-mosaic' && state.photos.length > 1) {
      setStatus(`${state.photos.length} photos loaded; the poster uses the first photo (${state.photos[0].name}).`);
    }
  }

  async function load(files) {
    const list = [...(files || [])].filter(Boolean);
    if (!list.length) return;
    const seq = (loadSeq += 1);
    const loaded = [];
    state.busy = true;
    syncControls();
    element.dataset.state = 'loading';
    setStatus(list.length > 1 ? `Reading ${list.length} photos…` : `Reading ${list[0].name || 'photo'}…`);
    try {
      for (const file of list) {
        const img = await loadImage(file, { assetBase });
        const name = file.name || 'photo';
        loaded.push({ ...img, name, caption: name.replace(/\.[^.]+$/, ''),
          crop: defaultCrop(), analysis: undefined, warnings: [] });
      }
      if (seq !== loadSeq || destroyed) {
        loaded.forEach((p) => p.bitmap.close());
        return;
      }
      state.photos.forEach((p) => p.bitmap.close());
      state.photos = loaded;
      state.busy = false;
      relayout();
      element.dataset.state = 'ready';
      if (state.model.cells.length) {
        setStatus(state.layout === 'poster-mosaic' && loaded.length > 1
          ? `${loaded.length} photos loaded; the poster uses the first photo (${loaded[0].name}).`
          : loaded.length > 1
            ? `${loaded.length} photos loaded.`
            : `${loaded[0].name} loaded (${loaded[0].w} × ${loaded[0].h} px).`);
      }
    } catch (err) {
      loaded.forEach((p) => p.bitmap.close());
      if (seq !== loadSeq) return;
      state.busy = false;
      syncControls();
      element.dataset.state = state.photos.length ? 'ready' : 'error';
      setStatus(err.message || String(err), true);
    }
  }

  async function exportBlob() {
    if (!state.photos.length) throw new Error('photosheet: no photo loaded');
    renderNow();
    return exportJpeg(ui.canvas);
  }

  async function exportBlobs() {
    if (!state.photos.length) throw new Error('photosheet: no photo loaded');
    const output = [];
    for (const model of state.pages) {
      const canvas = document.createElement('canvas');
      canvas.width = model.width;
      canvas.height = model.height;
      drawSheet(canvas.getContext('2d'), model, state.photos,
        { cutLines: state.cutLines && state.layout !== 'poster-mosaic' });
      output.push(await exportJpeg(canvas));
    }
    return output;
  }

  function fileName(index = 0) {
    const stem = `photosheet-${state.layout}-${state.sheet}-${state.orientation}`;
    const number = String(index + 1).padStart(Math.max(2, String(state.pages.length).length), '0');
    return `${stem}${state.pages.length > 1 ? `-${number}` : ''}.jpg`;
  }

  async function download() {
    downloadFiles([await exportBlob()], state.page);
  }

  function downloadFiles(blobs, startIndex = 0) {
    blobs.forEach((blob, index) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName(startIndex + index);
      a.hidden = true;
      element.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
    if (blobs.length > 1) setStatus(`${blobs.length} JPEGs downloaded in page order.`);
  }

  async function downloadAll() {
    downloadFiles(await exportBlobs());
  }

  async function share() {
    const blobs = state.pages.length > 1 ? await exportBlobs() : [await exportBlob()];
    const files = blobs.map((blob, index) => new File([blob], fileName(index), { type: 'image/jpeg' }));
    try {
      await navigator.share({ files, title: 'Photo sheet' });
    } catch (err) {
      if (err && err.name !== 'AbortError') setStatus(`Sharing failed: ${err.message}`, true);
    }
  }

  async function print() {
    const blob = await exportBlob();
    return printSheet(blob, getSheet(state.sheet), state.orientation);
  }

  function guard(fn) {
    return () => fn().catch((err) => setStatus(err.message || String(err), true));
  }

  // --- wiring ---------------------------------------------------------------
  const on = (node, type, fn, opts) => {
    node.addEventListener(type, fn, opts);
    cleanups.push(() => node.removeEventListener(type, fn, opts));
  };
  const cleanups = [];

  on(ui.fileInput, 'change', () => {
    load(ui.fileInput.files);
    ui.fileInput.value = '';
  });
  on(ui.layout, 'change', () => update({ layout: ui.layout.value }));
  on(ui.sheet, 'change', () => update({ sheet: ui.sheet.value }));
  on(ui.orientation, 'change', () => update({ orientation: ui.orientation.value }));
  on(ui.cutLines, 'change', () => update({ cutLines: ui.cutLines.checked }));
  on(ui.autoCrop, 'change', () => update({ autoCrop: ui.autoCrop.checked }));
  on(ui.guidesToggle, 'change', () => update({ guides: ui.guidesToggle.checked }));
  on(ui.rows, 'change', () => update({ rows: ui.rows.value }));
  on(ui.cols, 'change', () => update({ cols: ui.cols.value }));
  on(ui.contactRows, 'change', () => update({ contactRows: ui.contactRows.value }));
  on(ui.contactCols, 'change', () => update({ contactCols: ui.contactCols.value }));
  on(ui.mosaicRows, 'change', () => update({ mosaicRows: ui.mosaicRows.value }));
  on(ui.mosaicCols, 'change', () => update({ mosaicCols: ui.mosaicCols.value }));
  on(ui.captions, 'change', () => update({ captions: ui.captions.checked }));
  on(ui.page, 'change', () => { state.page = Number(ui.page.value); relayout(); });
  on(ui.download, 'click', guard(download));
  on(ui.downloadAll, 'click', guard(downloadAll));
  on(ui.print, 'click', guard(print));
  on(ui.share, 'click', guard(share));
  on(ui.reset, 'click', () => {
    state.photos.forEach((p) => { p.crop = p.reset || defaultCrop(); });
    renderNow();
  });
  on(element, 'dragover', (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    element.classList.add('ps-dragover');
  });
  on(element, 'dragleave', (e) => {
    if (!element.contains(e.relatedTarget)) element.classList.remove('ps-dragover');
  });
  on(element, 'drop', (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    element.classList.remove('ps-dragover');
    load(e.dataTransfer.files);
  });

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
  ro?.observe(ui.stage);
  on(globalThis, 'resize', fit);

  try {
    const probe = new File([new Uint8Array(1)], 'probe.jpg', { type: 'image/jpeg' });
    ui.share.hidden = !(navigator.canShare && navigator.canShare({ files: [probe] }));
  } catch {
    ui.share.hidden = true;
  }

  element.dataset.state = 'empty';
  relayout();
  setStatus('Choose a photo, or drop one here, to start.');

  return {
    /** Apply new options (same keys as mount()). */
    set: (opts) => update(opts),
    /** Load File/Blob objects (as from an <input type=file>). */
    load,
    /** Render the sheet and resolve a 300-DPI JPEG Blob. */
    exportBlob,
    /** Render every page or poster tile, in page order, as 300-DPI JPEG Blobs. */
    exportBlobs,
    /** Open the true-size print view. */
    print,
    /** Current settings and photo count (no image data). */
    get state() {
      return {
        ...Object.fromEntries(PREF_KEYS.map((k) => [k, state[k]])),
        photos: state.photos.map((p) => ({
          name: p.name,
          caption: p.caption,
          w: p.w,
          h: p.h,
          crop: { ...p.crop },
          // face analysis: null until analysed (or when no face mode is on)
          face: p.analysis === undefined ? null : {
            available: p.analysis !== null,
            faces: p.analysis ? p.analysis.faces.length : 0,
            warnings: (p.warnings || []).map((wn) => wn.code),
            metrics: p.result ? { ...p.result.metrics } : null,
          },
        })),
        cells: state.model.cells.map(({ x, y, w, h, photoIndex }) => ({ x, y, w, h, photoIndex })),
        width: state.model.width,
        height: state.model.height,
        page: state.page + 1,
        pages: state.pages.length,
      };
    },
    /** Remove photosheet from the element and free its memory. */
    destroy() {
      destroyed = true;
      cancelAnimationFrame(frame);
      cleanups.forEach((fn) => fn());
      ro?.disconnect();
      pz.destroy();
      state.photos.forEach((p) => p.bitmap.close());
      state.photos = [];
      element.replaceChildren();
      element.classList.remove('photosheet', 'ps-empty', 'ps-dragover');
      delete element.dataset.photos;
      delete element.dataset.cells;
      delete element.dataset.state;
      delete element.dataset.face;
      delete element.dataset.pages;
    },
  };
}
