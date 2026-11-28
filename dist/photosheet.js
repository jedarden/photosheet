// photosheet: lay copies of photos out on print sheets at exact sizes.
//
//   import { mount } from './photosheet.js';
//   const app = mount(element, { layout, sheet, orientation, cutLines, rows, cols, assetBase, persist });
//
// Photos stay in memory on this device; only layout preferences are stored.

import { computeCells, getLayout, getSheet, LAYOUTS, SHEETS } from './layouts.js';
import { clampCrop, defaultCrop, panCrop, zoomCrop } from './geometry.js';
import { loadImage } from './load.js';
import { drawSheet, exportJpeg } from './render.js';
import { buildUI } from './ui/controls.js';
import { createPanZoom } from './ui/panzoom.js';
import { printSheet } from './ui/print.js';

export const VERSION = '0.1.0';
export { LAYOUTS, SHEETS };

export const DEFAULTS = Object.freeze({
  layout: 'passport-us',
  sheet: '4x6',
  orientation: 'portrait',
  cutLines: true,
  rows: 2,
  cols: 2,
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
  for (const k of ['rows', 'cols']) {
    if (opts[k] !== undefined) {
      const n = Number.parseInt(opts[k], 10);
      if (Number.isFinite(n)) out[k] = Math.min(12, Math.max(1, n));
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
 * @param {string} [options.assetBase] URL of the directory holding vendor/
 *   (default: the directory of this module)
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
    photos: [], // { bitmap, w, h, name, crop }
    model: null,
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
      p.crop = panCrop(p, cell, p.crop, dx, dy);
      schedule();
    },
    onZoom(cell, factor) {
      const p = state.photos[cell.photoIndex];
      if (!p) return;
      p.crop = zoomCrop(p, cell, p.crop, factor);
      schedule();
    },
    onReset(cell) {
      const p = state.photos[cell.photoIndex];
      if (!p) return;
      p.crop = defaultCrop();
      schedule();
    },
  });

  function setStatus(text, isError = false) {
    ui.status.textContent = text;
    ui.status.classList.toggle('ps-error', isError);
  }

  function relayout() {
    const first = state.photos[0];
    state.model = computeCells(state.sheet, state.layout, state.orientation, {
      rows: state.rows,
      cols: state.cols,
      aspect: first ? first.w / first.h : undefined,
      photoCount: state.photos.length,
    });
    ui.canvas.width = state.model.width;
    ui.canvas.height = state.model.height;
    // keep each crop valid for the (possibly new) cell size
    for (const cell of state.model.cells) {
      const p = state.photos[cell.photoIndex];
      if (p) p.crop = clampCrop(p, cell, p.crop);
    }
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
  }

  function syncControls() {
    ui.layout.value = state.layout;
    ui.sheet.value = state.sheet;
    ui.orientation.value = state.orientation;
    ui.cutLines.checked = state.cutLines;
    ui.rows.value = String(state.rows);
    ui.cols.value = String(state.cols);
    const grid = state.layout === 'grid';
    ui.rowsField.hidden = !grid;
    ui.colsField.hidden = !grid;
    const has = state.photos.length > 0 && state.model && state.model.cells.length > 0;
    ui.download.disabled = !has || state.busy;
    ui.print.disabled = !has || state.busy;
    ui.share.disabled = !has || state.busy;
    ui.reset.disabled = !has;
    element.classList.toggle('ps-empty', state.photos.length === 0);
    element.dataset.photos = String(state.photos.length);
    element.dataset.cells = String(state.model ? state.model.cells.length : 0);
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
    drawSheet(ctx, state.model, state.photos, { cutLines: state.cutLines });
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderNow(); });
  }

  function update(opts, { save = true } = {}) {
    Object.assign(state, sanitize(opts));
    if (persist && save) writePrefs(state);
    relayout();
  }

  async function load(files) {
    const list = [...(files || [])].filter(Boolean);
    if (!list.length) return;
    const seq = (loadSeq += 1);
    state.busy = true;
    syncControls();
    element.dataset.state = 'loading';
    setStatus(list.length > 1 ? `Reading ${list.length} photos…` : `Reading ${list[0].name || 'photo'}…`);
    try {
      const loaded = [];
      for (const file of list) {
        const img = await loadImage(file, { assetBase });
        loaded.push({ ...img, name: file.name || 'photo', crop: defaultCrop() });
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
        setStatus(loaded.length > 1
          ? `${loaded.length} photos loaded.`
          : `${loaded[0].name} loaded (${loaded[0].w} × ${loaded[0].h} px).`);
      }
    } catch (err) {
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

  function fileName() {
    return `photosheet-${state.layout}-${state.sheet}-${state.orientation}.jpg`;
  }

  async function download() {
    const blob = await exportBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    a.hidden = true;
    element.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function share() {
    const blob = await exportBlob();
    const file = new File([blob], fileName(), { type: 'image/jpeg' });
    try {
      await navigator.share({ files: [file], title: 'Photo sheet' });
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
  on(ui.rows, 'change', () => update({ rows: ui.rows.value }));
  on(ui.cols, 'change', () => update({ cols: ui.cols.value }));
  on(ui.download, 'click', guard(download));
  on(ui.print, 'click', guard(print));
  on(ui.share, 'click', guard(share));
  on(ui.reset, 'click', () => {
    state.photos.forEach((p) => { p.crop = defaultCrop(); });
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
    /** Open the true-size print view. */
    print,
    /** Current settings and photo count (no image data). */
    get state() {
      return {
        ...Object.fromEntries(PREF_KEYS.map((k) => [k, state[k]])),
        photos: state.photos.map((p) => ({ name: p.name, w: p.w, h: p.h, crop: { ...p.crop } })),
        cells: state.model.cells.map(({ x, y, w, h, photoIndex }) => ({ x, y, w, h, photoIndex })),
        width: state.model.width,
        height: state.model.height,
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
    },
  };
}
