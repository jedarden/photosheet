# photosheet Plan

## Overview

photosheet is an open-source, browser-only tool that lays copies of photos out
on print sheets (4×6, 5×7, US Letter, A4) at exact physical sizes: a sheet of
six 2×2 passport photos, four 2×3 wallet photos, 2×6 photo strips, or any grid
of copies. People order the sheet as an ordinary 4×6 print, or print a Letter/A4
page at home, and cut it up. Version 0.2 adds on-device face-aware cropping so
a passport photo is sized to the official head-height rule automatically.
Version 0.3 adds photocards, contact sheets and multi-print poster mosaics.

Photos never leave the device. There is no server component.

## Scope lock

In scope:

- Sheets: 4×6 (portrait and landscape), 5×7, US Letter, A4.
- Layouts: `passport-us` (2×2 in), `passport-35x45` (35×45 mm), `wallet-2x3`,
  `wallet-2.5x3.5`, `strip-2x6` (four frames per strip), `grid` (rows × columns
  chosen by the user), `border` (one photo, whole image, white border).
- Per-cell pan and zoom (drag, pinch, wheel, arrow keys), optional cut lines,
  JPEG download at exactly 300 DPI, a Print button for Letter/A4 that prints at
  true size, and the Web Share API for sending the file to a phone photo app.
- v0.2: face-aware auto-crop (MediaPipe) for passport layouts and face-safe
  cropping for the other layouts, plus passport warnings.
- v0.3: 55×85 mm photocards, paged contact sheets with optional filename
  captions, and row-major poster mosaics made of 4×6 JPEG tiles.

Out of scope (deliberately): background replacement or any retouching of a
passport photo (the US State Department rejects digitally altered photos; we
warn instead), accounts, uploads, server-side processing, analytics or SEO copy
inside the app, print ordering integrations.

## Acceptance scenarios

1. Load a 4:5 JPEG, choose `wallet-2x3` on 4×6 portrait, download. The file is
   1200×1800 px, its JFIF header says 300×300 DPI, and the four cells are each
   600×900 px with the photo centre-cropped.
2. Choose `passport-us` on 4×6. The download holds six 600×600 cells laid out
   2 across, 3 down, with 1 px #bbb cut lines when cut lines are on.
3. Load an iPhone HEIC photo in Chrome or Firefox. It decodes (lazy-loaded
   decoder) and lays out like a JPEG. A phone JPEG with EXIF orientation 6 is
   shown upright.
4. Drag inside a cell; every copy of that photo follows. Reload with the same
   file: defaults are back (no persisted photo data).
5. Choose US Letter + Print. Chrome's print preview shows the cells at their
   true physical size (a 2×2 cell measures 2 in with no "fit to page" scaling).
6. v0.2: load a head-and-shoulders portrait, choose `passport-us`. The crop puts
   chin-to-crown at 1 3/16 in (356 px ±12) and the eye line 1 1/8–1 3/8 in from
   the bottom. A grey background, closed eyes or a turned head each produce a
   visible warning. No network request is made to any host other than the
   page's own origin.
7. v0.3: choose `photocard-55x85` on a 4×6 landscape sheet. Two 650×1004 px
   cards fit in a 1800×1200 px JPEG with 300 DPI JFIF density.
8. v0.3: load more photos than the chosen contact grid holds. Each photo appears
   once across numbered pages; filename captions can be turned on or off. The
   selected page and all pages export as 300 DPI JPEGs.
9. v0.3: choose `poster-mosaic`, 2 rows and 2 columns. Four numbered 4×6
   portrait JPEGs represent one continuous, centred source crop in row-major
   order, without cut-line seams. Each JPEG is 1200×1800 px at 300 DPI.

## Architecture

- **Plain ES modules, no framework, no bundler required.** `src/` is what ships.
  A `scripts/release.mjs` step copies `src/`, `vendor/` and `models/` into
  `dist/` and writes `dist/VERSION`; a consumer vendors `dist/` from a tag.
- **Embedding API:** `import { mount } from './photosheet.js'` and
  `mount(element, { layout, sheet, orientation, cutLines, assetBase })`.
  `assetBase` (default: the module's own URL) locates vendor files and models,
  so the app works under any path. All UI text and styles live inside the
  mounted element (styles scoped under `.photosheet`); the host page owns
  everything around it. `index.html` in the repo is a minimal standalone host.
- **Rendering:** one offscreen canvas at sheet size × 300 DPI, drawn from the
  layout description; the on-screen preview is the same canvas scaled down.
  Export = `canvas.toBlob('image/jpeg', 0.95)` then a JFIF APP0 density patch
  (canvas output carries no DPI).
- **True-size printing:** a print stylesheet sets `@page { size: <sheet>; margin: 0 }`
  and an `<img>` of the rendered sheet at its physical width in inches.
- **Image loading:** `createImageBitmap(file, { imageOrientation: 'from-image' })`.
  If that fails and the file is HEIC/HEIF, lazy-load the vendored `heic2any`
  (pinned, MIT) and retry. Large photos are downscaled to at most 4096 px on the
  long edge after decode to bound memory on phones.
- **Face pipeline (v0.2), lazy-loaded only for passport layouts or when the user
  turns on auto-crop:** MediaPipe Tasks Vision (Apache-2.0), pinned version,
  WASM runtime and models vendored under `vendor/mediapipe/` and `models/`
  (decided 2026-11-28, option B in `docs/notes/face-crop.md`: runtime 0.10.35,
  the last release without the usage-metrics logger, plus Face Landmarker and
  the binary selfie segmenter, 15.6 MB raw / ~6.9 MB gzip; the multiclass
  segmenter alone would add 16 MB):
  - Face Landmarker → chin (landmark 152), eye centres, roll, yaw estimate,
    eye-blink blendshapes.
  - Selfie segmenter (person mask) → topmost person pixel above the face box =
    crown, with the proportional estimate as fallback; hats are a known
    limitation, flagged when the person mask rises far above the proportional
    estimate. Non-person pixels → background brightness and uniformity.
  - Crop math (`src/face/crop.js`, pure, unit-tested): rotate to level eyes,
    scale chin→crown to the layout's target, place eye line per layout rule,
    centre horizontally on the face midline, clamp to image bounds and warn if
    the crop runs off the photo or the source has < target px.
  - Fallback when no face, several faces or the models fail: centre crop with
    a notice; the manual pan/zoom always remains available.

## Components

| Path | Responsibility |
| --- | --- |
| `src/photosheet.js` | `mount()`, state, event wiring |
| `src/layouts.js` | sheet and layout definitions; `computeCells(sheet, layout, orientation)` |
| `src/render.js` | draw cells, cut lines, export blob |
| `src/jfif.js` | set JFIF density on a JPEG byte array |
| `src/load.js` | file → oriented, bounded ImageBitmap (HEIC fallback) |
| `src/ui/` | controls, cell pan/zoom, print view |
| `src/face/` | v0.2 detector wrapper, segmentation, `crop.js`, warnings |
| `vendor/`, `models/` | pinned third-party code and models with `THIRD_PARTY_NOTICES.md` |
| `tests/unit/` | `node --test` for layouts, jfif, crop math |
| `tests/e2e/` | Playwright 1.59.x specs |

## Data models

```js
// Sheet: physical size in inches
{ id: '4x6', widthIn: 4, heightIn: 6 }
// Layout: cell size and arrangement rule
{ id: 'passport-us', cellIn: [2, 2], fill: 'max', face: { headIn: [1, 1.375], target: 1.1875, eyeFromBottomIn: [1.125, 1.375] } }
// Cell (computed, px at 300 DPI)
{ x, y, w, h, photoIndex }
// Photo state (in memory only)
{ bitmap, crop: { cx, cy, scale, rotation }, faces?: {...}, warnings: [] }
```

Cells are packed in a centred grid with the largest count that fits the sheet
in the chosen orientation; leftover space is split evenly as white margin.

## Implementation phases

- [x] **Phase 1 — core sheets (v0.1.0).** Layouts, sheets, load (incl. HEIC and
  orientation), pan/zoom, cut lines, export with DPI, print view, share,
  standalone `index.html` with the feedback toolbar, unit + e2e tests, release
  script, notices. Acceptance scenarios 1–5.
- [x] **Phase 2 — face-aware crop (v0.2.0).** Vendored MediaPipe runtime and
  models, crop math, passport warnings, face-safe crop for non-passport
  layouts, test fixtures. Acceptance scenario 6.
- [x] **Phase 3 — more sheet types (v0.3.0).** Photocard (55×85 mm), contact
  sheet (many different photos with optional captions), poster mosaic across
  several 4×6 prints.

## Testing

- **Oracle:** the exported file itself. Tests decode the JPEG and check pixel
  dimensions, the JFIF density bytes, and cell placement by sampling a
  synthetic test image (solid colour quadrants with a known marker), not
  screenshots of the UI.
- Unit tests run with `node --test`; e2e runs Playwright against a local static
  server through the shared bench browser (`ws://bench:3001/`,
  `exposeNetwork: '<loopback>'`, at most 2 workers).
- Face fixtures must be licence-clean (CC0/public-domain portraits from
  Wikimedia Commons, source URLs recorded in `tests/fixtures/SOURCES.md`) with
  hand-measured chin and crown rows. Never commit a user's own photos.
- Inner-loop budget: unit tests < 5 s; e2e suite < 2 min.

## Security and privacy

No network requests beyond the page's own origin (asserted in e2e by
recording requests). No storage of photos; only layout preferences may go in
`localStorage`. Third-party code is vendored at pinned versions, never loaded
from a CDN at runtime.

## Release and distribution

Semver tags `vX.Y.Z` with `VERSION` at the repo root. A consumer vendors
`dist/` from a tag. The hosted instance (jedarden.com) is a separate
distribution: its landing pages, copy and analytics live in that site's repo,
never here.

## Deferred

- Argo CI template for this repo (`photosheet-ci`) — added once Phase 1 lands;
  until then the e2e suite runs locally against bench and in the consuming site's
  test suite.
- Other countries' passport rules beyond US 2×2 and the 35×45 mm family.
- PDF export (the print view covers home printing).
