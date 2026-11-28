// Per-cell pan and zoom: pointer drag, two-finger pinch, mouse wheel and keys.
// Each cell gets a focusable overlay positioned over the preview canvas; every
// gesture is reported against the cell's photo, so all copies of that photo
// move together.

const KEY_PAN = 0.04; // fraction of the cell per arrow key press
const KEY_ZOOM = 1.1;

/**
 * @param {HTMLElement} layer  absolutely positioned layer over the canvas
 * @param {object} handlers  { onPan(cell, dx, dy), onZoom(cell, factor), onReset(cell), onEmptyActivate(), scale() }
 *   where dx/dy are in sheet px and scale() returns sheet px per CSS px.
 */
export function createPanZoom(layer, handlers) {
  let sheet = { width: 1, height: 1, cells: [] };
  const pointers = new Map(); // pointerId -> { x, y, cellIndex }
  let pinchDist = 0;

  function cellOf(target) {
    const node = target.closest && target.closest('.ps-cell');
    if (!node || !layer.contains(node)) return null;
    return sheet.cells[Number(node.dataset.index)] || null;
  }

  function onPointerDown(e) {
    const cell = cellOf(e.target);
    if (!cell) return;
    if (handlers.isEmpty()) {
      handlers.onEmptyActivate();
      return;
    }
    e.preventDefault();
    e.target.closest('.ps-cell').focus({ preventScroll: true });
    try {
      layer.setPointerCapture(e.pointerId);
    } catch {
      // synthetic or already-released pointer: drag still works without capture
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, cell });
    if (pointers.size === 2) pinchDist = distance();
  }

  function onPointerMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    const k = handlers.scale();
    if (pointers.size >= 2) {
      p.x = e.clientX;
      p.y = e.clientY;
      const d = distance();
      if (pinchDist > 0 && d > 0) handlers.onZoom(firstCell(), d / pinchDist);
      pinchDist = d;
      return;
    }
    const dx = (e.clientX - p.x) * k;
    const dy = (e.clientY - p.y) * k;
    p.x = e.clientX;
    p.y = e.clientY;
    if (dx || dy) handlers.onPan(p.cell, dx, dy);
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
  }

  function onWheel(e) {
    const cell = cellOf(e.target);
    if (!cell || handlers.isEmpty()) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    handlers.onZoom(cell, Math.exp(-e.deltaY * unit * 0.0015));
  }

  function onKeyDown(e) {
    const cell = cellOf(e.target);
    if (!cell) return;
    if (handlers.isEmpty()) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handlers.onEmptyActivate();
      }
      return;
    }
    const step = Math.max(cell.w, cell.h) * KEY_PAN;
    const moves = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    if (moves[e.key]) handlers.onPan(cell, ...moves[e.key]);
    else if (e.key === '+' || e.key === '=') handlers.onZoom(cell, KEY_ZOOM);
    else if (e.key === '-' || e.key === '_') handlers.onZoom(cell, 1 / KEY_ZOOM);
    else if (e.key === '0') handlers.onReset(cell);
    else return;
    e.preventDefault();
  }

  function distance() {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  function firstCell() {
    return pointers.values().next().value.cell;
  }

  layer.addEventListener('pointerdown', onPointerDown);
  layer.addEventListener('pointermove', onPointerMove);
  layer.addEventListener('pointerup', onPointerUp);
  layer.addEventListener('pointercancel', onPointerUp);
  layer.addEventListener('wheel', onWheel, { passive: false });
  layer.addEventListener('keydown', onKeyDown);

  return {
    /** Rebuild the overlays for a new sheet model. */
    setSheet(next, photoCount) {
      sheet = next;
      pointers.clear();
      const frag = document.createDocumentFragment();
      sheet.cells.forEach((c, i) => {
        const d = document.createElement('div');
        d.className = 'ps-cell';
        d.dataset.index = String(i);
        d.dataset.photo = String(c.photoIndex);
        d.tabIndex = 0;
        d.setAttribute('role', 'group');
        d.setAttribute('aria-label', photoCount
          ? `Photo ${c.photoIndex + 1}, copy ${i + 1}: drag or use arrow keys to move, + and − to zoom`
          : `Empty cell ${i + 1}: choose a photo`);
        d.style.left = `${(c.x / sheet.width) * 100}%`;
        d.style.top = `${(c.y / sheet.height) * 100}%`;
        d.style.width = `${(c.w / sheet.width) * 100}%`;
        d.style.height = `${(c.h / sheet.height) * 100}%`;
        frag.append(d);
      });
      layer.replaceChildren(frag);
    },
    destroy() {
      layer.removeEventListener('pointerdown', onPointerDown);
      layer.removeEventListener('pointermove', onPointerMove);
      layer.removeEventListener('pointerup', onPointerUp);
      layer.removeEventListener('pointercancel', onPointerUp);
      layer.removeEventListener('wheel', onWheel);
      layer.removeEventListener('keydown', onKeyDown);
    },
  };
}
