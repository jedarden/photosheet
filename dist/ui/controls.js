// Builds the photosheet DOM inside the mounted element and returns references.

import { SHEETS, LAYOUTS } from '../layouts.js';
import { CSS } from './styles.js';

let uid = 0;

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) if (c) node.append(c);
  return node;
}

function field(labelText, control, extraClass = '') {
  const id = `ps-${(uid += 1)}`;
  control.id = id;
  return el('div', { class: `ps-field ${extraClass}`.trim() }, [
    el('label', { for: id, text: labelText }), control,
  ]);
}

function select(name, options) {
  const s = el('select', { name });
  for (const [value, label] of options) s.append(el('option', { value, text: label }));
  return s;
}

export function buildUI(root) {
  root.classList.add('photosheet');
  const style = el('style', { text: CSS });

  const fileInput = el('input', {
    type: 'file', name: 'photos', multiple: true,
    accept: 'image/*,.heic,.heif',
  });
  const fileLabel = el('label', { class: 'ps-file' }, [document.createTextNode('Choose photos'), fileInput]);

  const layout = select('layout', LAYOUTS.map((l) => [l.id, l.label]));
  const rows = el('input', { type: 'number', name: 'rows', min: '1', max: '12', step: '1', inputMode: 'numeric' });
  const cols = el('input', { type: 'number', name: 'cols', min: '1', max: '12', step: '1', inputMode: 'numeric' });
  const contactRows = el('input', { type: 'number', name: 'contactRows', min: '1', max: '12', step: '1', inputMode: 'numeric' });
  const contactCols = el('input', { type: 'number', name: 'contactCols', min: '1', max: '12', step: '1', inputMode: 'numeric' });
  const mosaicRows = el('input', { type: 'number', name: 'mosaicRows', min: '1', max: '6', step: '1', inputMode: 'numeric' });
  const mosaicCols = el('input', { type: 'number', name: 'mosaicCols', min: '1', max: '6', step: '1', inputMode: 'numeric' });
  const page = select('page', []);
  const sheet = select('sheet', SHEETS.map((s) => [s.id, s.label]));
  const orientation = select('orientation', [['portrait', 'Portrait'], ['landscape', 'Landscape']]);
  const cutLines = el('input', { type: 'checkbox', name: 'cutLines' });
  const cutId = `ps-${(uid += 1)}`;
  cutLines.id = cutId;
  const check = (name, labelText) => {
    const input = el('input', { type: 'checkbox', name });
    input.id = `ps-${(uid += 1)}`;
    const wrap = el('div', { class: 'ps-field ps-check' }, [input, el('label', { for: input.id, text: labelText })]);
    return { input, wrap };
  };
  const autoCrop = check('autoCrop', 'Keep faces in frame');
  const guides = check('guides', 'Face guides');
  const captions = check('captions', 'Captions');

  const rowsField = field('Rows', rows);
  const colsField = field('Columns', cols);
  const contactRowsField = field('Contact rows', contactRows);
  const contactColsField = field('Contact columns', contactCols);
  const mosaicRowsField = field('Poster rows', mosaicRows);
  const mosaicColsField = field('Poster columns', mosaicCols);
  const pageField = field('Page', page);
  const controls = el('div', { class: 'ps-controls' }, [
    fileLabel,
    field('Layout', layout),
    rowsField,
    colsField,
    contactRowsField,
    contactColsField,
    mosaicRowsField,
    mosaicColsField,
    captions.wrap,
    pageField,
    field('Sheet', sheet),
    field('Orientation', orientation),
    el('div', { class: 'ps-field ps-check' }, [cutLines, el('label', { for: cutId, text: 'Cut lines' })]),
    autoCrop.wrap,
    guides.wrap,
  ]);

  const status = el('p', { class: 'ps-status', role: 'status', 'aria-live': 'polite' });
  const warnings = el('ul', { class: 'ps-warnings', 'aria-live': 'polite', hidden: true });
  const canvas = el('canvas', { class: 'ps-canvas', 'aria-hidden': 'true' });
  const cells = el('div', { class: 'ps-cells' });
  const guideLayer = el('div', { class: 'ps-guides', 'aria-hidden': 'true' });
  const sheetBox = el('div', { class: 'ps-sheet' }, [canvas, guideLayer, cells]);
  const stage = el('div', { class: 'ps-stage' }, [sheetBox]);
  const hint = el('p', {
    class: 'ps-hint',
    text: 'Drag a photo to move it. Pinch, scroll, or press + and − to zoom; arrow keys move the focused photo.',
  });

  const download = el('button', { type: 'button', name: 'download', class: 'ps-primary', text: 'Download JPEG' });
  const downloadAll = el('button', { type: 'button', name: 'downloadAll', text: 'Download all JPEGs', hidden: true });
  const print = el('button', { type: 'button', name: 'print', text: 'Print' });
  const share = el('button', { type: 'button', name: 'share', text: 'Share', hidden: true });
  const reset = el('button', { type: 'button', name: 'reset', text: 'Reset crop' });
  const actions = el('div', { class: 'ps-actions' }, [download, downloadAll, print, share, reset]);

  root.replaceChildren(style, controls, status, warnings, stage, hint, actions);

  return {
    root, fileInput, layout, rows, cols, rowsField, colsField,
    contactRows, contactCols, contactRowsField, contactColsField,
    mosaicRows, mosaicCols, mosaicRowsField, mosaicColsField,
    captions: captions.input, captionsField: captions.wrap, page, pageField,
    sheet, orientation, cutLines,
    autoCrop: autoCrop.input, autoCropField: autoCrop.wrap, guidesToggle: guides.input, guidesField: guides.wrap,
    status, warnings, stage, sheetBox, canvas, cells, guides: guideLayer,
    download, downloadAll, print, share, reset,
  };
}
