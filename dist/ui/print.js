// True-size print view. The rendered sheet is shown as an <img> whose CSS width
// and height are the sheet's physical size, on a page whose `@page` size is the
// sheet with zero margins, so the browser prints it 1:1 with no fit-to-page
// scaling. The view is added to <body> only while printing and removed on
// `afterprint`; everything else on the page is hidden for the duration.

import { printSize } from '../layouts.js';

export const PRINTING_CLASS = 'photosheet-printing';

export function printCss(size) {
  return `
@page { size: ${size.page}; margin: 0; }
.photosheet-print { display: none; }
@media print {
  html.${PRINTING_CLASS}, html.${PRINTING_CLASS} body {
    margin: 0 !important; padding: 0 !important; background: #fff !important;
    width: auto !important; height: auto !important; min-height: 0 !important;
  }
  html.${PRINTING_CLASS} body > :not(.photosheet-print) { display: none !important; }
  html.${PRINTING_CLASS} body > .photosheet-print {
    display: block !important; position: absolute; left: 0; top: 0; margin: 0; padding: 0;
    width: ${size.width}; height: ${size.height}; overflow: hidden; break-inside: avoid;
  }
  .photosheet-print img {
    display: block; width: ${size.width}; height: ${size.height};
    max-width: none; max-height: none; margin: 0; border: 0;
  }
}`;
}

let active = null;

/**
 * Show the print view for a rendered sheet and open the print dialog.
 * @param {Blob} blob rendered sheet image
 * @param {object} sheet sheet definition, @param {string} orientation
 * @returns {Promise<() => void>} cleanup (also run automatically on afterprint)
 */
export async function printSheet(blob, sheet, orientation, win = window) {
  if (active) active();
  const doc = win.document;
  const size = printSize(sheet, orientation);
  const url = URL.createObjectURL(blob);
  const box = doc.createElement('div');
  box.className = 'photosheet-print';
  const style = doc.createElement('style');
  style.textContent = printCss(size);
  const img = doc.createElement('img');
  img.alt = '';
  img.src = url;
  img.style.width = size.width;
  img.style.height = size.height;
  box.append(style, img);
  doc.body.append(box);
  try {
    await img.decode();
  } catch {
    // printing still works once the image finishes loading
  }
  doc.documentElement.classList.add(PRINTING_CLASS);

  const cleanup = () => {
    win.removeEventListener('afterprint', cleanup);
    doc.documentElement.classList.remove(PRINTING_CLASS);
    box.remove();
    URL.revokeObjectURL(url);
    if (active === cleanup) active = null;
  };
  active = cleanup;
  win.addEventListener('afterprint', cleanup);
  win.print();
  return cleanup;
}
