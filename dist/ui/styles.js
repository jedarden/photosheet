// Component styles, injected inside the mounted element and scoped under
// `.photosheet` so the host page's own styles are left alone.

export const CSS = `
.photosheet {
  --ps-fg: #1d2329; --ps-muted: #5b6670; --ps-bg: #ffffff; --ps-panel: #f4f6f8;
  --ps-line: #d5dbe1; --ps-accent: #1f6feb; --ps-accent-fg: #ffffff; --ps-danger: #b42318;
  color: var(--ps-fg); font: 15px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  display: flex; flex-direction: column; gap: 12px; max-width: 1100px; margin: 0 auto;
  padding: 12px; box-sizing: border-box;
}
.photosheet *, .photosheet *::before, .photosheet *::after { box-sizing: border-box; }
.photosheet .ps-controls {
  display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: flex-end;
  background: var(--ps-panel); border: 1px solid var(--ps-line); border-radius: 10px; padding: 10px 12px;
}
.photosheet .ps-field { display: flex; flex-direction: column; gap: 3px; font-size: 13px; color: var(--ps-muted); }
.photosheet .ps-field select, .photosheet .ps-field input[type=number] {
  font: inherit; font-size: 15px; color: var(--ps-fg); background: var(--ps-bg);
  border: 1px solid var(--ps-line); border-radius: 7px; padding: 6px 8px; min-height: 36px;
}
.photosheet .ps-field input[type=number] { width: 4.5em; }
.photosheet .ps-check { flex-direction: row; align-items: center; gap: 6px; min-height: 36px; font-size: 15px; color: var(--ps-fg); }
.photosheet .ps-check input { width: 18px; height: 18px; margin: 0; }
.photosheet [hidden] { display: none !important; }
.photosheet button, .photosheet .ps-file {
  font: inherit; font-size: 15px; display: inline-flex; align-items: center; justify-content: center;
  min-height: 40px; padding: 8px 14px; border-radius: 8px; cursor: pointer;
  border: 1px solid var(--ps-line); background: var(--ps-bg); color: var(--ps-fg);
}
.photosheet .ps-file, .photosheet button.ps-primary {
  background: var(--ps-accent); border-color: var(--ps-accent); color: var(--ps-accent-fg); font-weight: 600;
}
.photosheet .ps-file input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.photosheet .ps-file:focus-within, .photosheet button:focus-visible,
.photosheet select:focus-visible, .photosheet input:focus-visible {
  outline: 3px solid color-mix(in srgb, var(--ps-accent) 45%, transparent); outline-offset: 2px;
}
.photosheet button:disabled { opacity: .45; cursor: not-allowed; }
.photosheet .ps-stage {
  display: flex; justify-content: center; align-items: flex-start; padding: 12px;
  background: #e9ecef; border-radius: 10px; min-height: 200px; overflow: hidden;
}
.photosheet.ps-dragover .ps-stage { outline: 3px dashed var(--ps-accent); outline-offset: -6px; }
.photosheet .ps-sheet { position: relative; flex: none; box-shadow: 0 1px 6px rgba(0,0,0,.25); background: #fff; }
.photosheet .ps-canvas { display: block; width: 100%; height: 100%; }
.photosheet .ps-cells { position: absolute; inset: 0; }
.photosheet .ps-cell { position: absolute; touch-action: none; cursor: grab; outline: none; }
.photosheet .ps-cell:active { cursor: grabbing; }
.photosheet .ps-cell:focus-visible { box-shadow: inset 0 0 0 3px var(--ps-accent); }
.photosheet.ps-empty .ps-cell { cursor: pointer; }
.photosheet .ps-status { margin: 0; min-height: 1.4em; color: var(--ps-muted); }
.photosheet .ps-status.ps-error { color: var(--ps-danger); }
.photosheet .ps-warnings {
  margin: 0; padding: 8px 12px 8px 30px; border-radius: 8px; font-size: 14px;
  background: #fff8e6; border: 1px solid #f0d28c; color: #5c4400;
}
.photosheet .ps-warnings li + li { margin-top: 3px; }
.photosheet .ps-warnings .ps-face-busy { list-style: none; margin-left: -18px; color: var(--ps-muted); }
.photosheet .ps-guides { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
.photosheet .ps-guide { position: absolute; height: 0; border-top: 1px dashed rgba(0, 170, 255, .95); }
.photosheet .ps-guide-eye { border-top-color: rgba(30, 200, 90, .95); }
.photosheet .ps-guide-eyeband { border: 0; background: rgba(30, 200, 90, .14); }
.photosheet .ps-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.photosheet .ps-hint { margin: 0; font-size: 13px; color: var(--ps-muted); }
@media (max-width: 540px) {
  .photosheet { padding: 8px; }
  .photosheet .ps-controls { padding: 8px; }
  .photosheet .ps-field { flex: 1 1 40%; }
  .photosheet .ps-field.ps-check { flex: 1 1 100%; }
  .photosheet .ps-actions button { flex: 1 1 45%; }
}
`;
