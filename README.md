# photosheet

Lay out copies of your photos on a print sheet at exact sizes: six 2×2 passport
photos on one 4×6 print, four wallet photos, photo-booth strips, or any grid of
copies, 55×85 mm photocards, contact sheets, or tiled posters on 4×6, 5×7, US Letter or A4. Order the sheet as an ordinary 4×6 print
(or print a page at home) and cut it up.

Everything runs in your browser. Photos are never uploaded, never stored, and
the app makes no network request to any other site.

For passport photos it finds the face on your device and sizes and places it
by the official rule (US 2×2 in: chin to top of head 1 3/16 in, eyes 1 1/8–1
3/8 in from the bottom), and warns about a grey background, closed eyes, a
turned head or a photo that is too small. It only crops, levels and scales the
photo; it never retouches it or replaces the background.

Version: 0.3.0 (see [VERSION](VERSION)). Plan: [docs/plan/plan.md](docs/plan/plan.md).

## What it does

- **Sheets:** 4×6 in, 5×7 in, US Letter, A4, in portrait or landscape.
- **Layouts:**

  | id | Cell | Notes |
  | --- | --- | --- |
  | `passport-us` | 2 × 2 in | six per 4×6 |
  | `passport-35x45` | 35 × 45 mm | UK/EU/most of the world |
  | `wallet-2x3` | 2 × 3 in | four per 4×6 |
  | `wallet-2.5x3.5` | 2.5 × 3.5 in | |
  | `strip-2x6` | 2 × 6 in strip | four frames per strip, two strips per 4×6 portrait |
  | `photocard-55x85` | 55 × 85 mm | packed as many as fit |
  | `grid` | sheet ÷ rows × columns | rows and columns 1–12 |
  | `contact` | sheet ÷ contact rows × columns | each photo once, across numbered pages |
  | `poster-mosaic` | one 4 × 6 in tile | numbered prints form one larger image |
  | `border` | whole photo | uncropped, inside a 0.25 in white border |

  Cells are packed in a centred grid with as many as fit the sheet in the
  chosen orientation; spare space becomes an even white margin.
- **Photos:** JPEG, PNG, WebP, and HEIC/HEIF (iPhone). EXIF orientation is
  honoured. HEIC is decoded natively where the browser can (Safari) and
  otherwise by a vendored decoder that is loaded only when a HEIC file is
  chosen. Photos larger than 4096 px on the long edge are scaled down after
  decoding to keep phones responsive. Choosing several photos fills the cells
  in turn (on a strip: one photo per frame).
- **Contact sheets:** choose 1–12 rows and columns (4×4 by default). Each
  loaded photo appears once, in file order; extra photos continue on numbered
  pages. Turn on Captions to print the filename without its extension below each
  photo. Choose a page to preview, print or download it, or download every page
  as numbered JPEGs.
- **Poster mosaics:** choose 1–6 rows and columns (2×2 by default). The source
  photo is centre-cropped over the complete poster, then split into continuous
  4×6 portrait tiles, numbered left-to-right, top-to-bottom. Download all
  tiles and arrange them in that order. Cut lines are disabled for mosaics so
  they do not create seams. The preview, Print and Download JPEG actions use
  the selected tile; Download all JPEGs exports the complete set.
- **Face-aware passport crop (v0.2):** on `passport-us` and
  `passport-35x45` the face is found on the device and the photo is levelled
  (eyes horizontal), scaled so chin-to-crown is the layout's target height and
  placed with the eyes in the allowed band, centred on the face:

  | Layout | Head (chin to top of head) | Eye line from the bottom | Background |
  | --- | --- | --- | --- |
  | `passport-us` | 1 3/16 in target (1–1 3/8 in allowed) | 1 1/4 in target (1 1/8–1 3/8 in) | white or off-white |
  | `passport-35x45` | 31.5 mm target (29–34 mm, UK HMPO) | 45 % from the top (40–70 %) | any plain light colour |

  Notices appear for: no face or several faces (centre crop, adjust by hand),
  a grey/dark or non-plain background, closed eyes, a turned head, an unclear
  top of the head (hat), a photo with too few pixels, and a photo with too
  little room around the head to place it. Optional dashed guide lines show
  the detected crown, eye line and chin and the allowed eye band on the
  preview (never in the download). Pan, zoom and Reset still work; Reset
  returns to the face crop. The photo is only cropped, rotated and scaled —
  no background replacement or retouching (altered photos are rejected).
- **Keep faces in frame:** on the other layouts (except `border`) a toggle
  finds faces and keeps all of them inside each cell instead of
  centre-cropping.
- **Pan and zoom per photo:** drag inside a cell, pinch, scroll, or focus a
  cell and use the arrow keys, `+`/`−`, and `0` to reset. Every copy of that
  photo follows.
- **Cut lines:** optional 1 px `#bbb` lines on the cell edges.
- **Download JPEG:** the sheet at exactly 300 DPI (a 4×6 sheet is 1200×1800
  px) with the density written into the JFIF header, so print services print
  it at true size.
- **Print:** prints the sheet at its physical size (`@page` set to the sheet
  size with no margins; turn off "fit to page" if your browser offers it).
  Use it for Letter/A4 sheets on a home printer.
- **Share:** on devices with the Web Share API (most phones) sends the JPEG to
  a photo app.

Only the layout choices (layout, sheet, orientation, cut lines, rows, columns,
contact rows/columns, captions, mosaic rows/columns, keep faces in frame, face guides) are remembered, in `localStorage` under
`photosheet:prefs`.

### Face detection: size and privacy

Face detection uses [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe)
0.10.35 (Apache-2.0) with the Face Landmarker and Selfie Segmenter models,
vendored and served from the same place as photosheet. They are downloaded
only when a passport layout or "Keep faces in frame" first needs them:

| File | Size | gzip |
| --- | --- | --- |
| `vendor/mediapipe/wasm/vision_wasm_internal.wasm` | 11.2 MB | 3.3 MB |
| `vendor/mediapipe/vision_bundle.mjs`, `wasm/vision_wasm_internal.js` | 0.46 MB | 0.12 MB |
| `models/face_landmarker.task` | 3.8 MB | 3.3 MB |
| `models/selfie_segmenter.tflite` | 0.25 MB | 0.21 MB |

About 15.6 MB in all (about 6.9 MB over a compressing server); the browser
caches them like any static file. The photo is analysed in the page, on the
CPU, and nothing about it leaves the device. MediaPipe 1.x sends usage
metrics to Google, so photosheet pins 0.10.35, which has no such code (see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
[docs/notes/face-crop.md](docs/notes/face-crop.md)). Browsers without
WebAssembly SIMD (Safari before 16.4) get the centre crop and a notice.

## Use it standalone

Serve the repository (or a copy of `dist/`) from any static web server and
open `index.html`. ES modules need `http(s)://`, not `file://`:

```sh
node scripts/serve.mjs            # http://127.0.0.1:4173/
```

Add `?feedback=1` to the URL to show the Agentation feedback toolbar (a
development aid; this is the only mode in which the page loads anything from
another site, namely React and Agentation from esm.sh).

## Embed it in your site

Vendor the contents of `dist/` from a release tag into your site, for example
at `/photosheet/`, then mount it into any element:

```html
<div id="sheet"></div>
<script type="module">
  import { mount } from '/photosheet/photosheet.js';
  const app = mount(document.getElementById('sheet'), {
    layout: 'passport-us',
    sheet: '4x6',
  });
</script>
```

Files to vendor from `dist/` (all are needed at runtime except where noted):

```
photosheet.js  layouts.js  geometry.js  jfif.js  load.js  render.js
ui/controls.js  ui/panzoom.js  ui/print.js  ui/styles.js
face/analyze.js  face/crop.js  face/warnings.js
vendor/heic2any/heic2any.min.js     # loaded only for HEIC photos
vendor/heic2any/LICENSE.md          # licence, keep with the file
vendor/mediapipe/vision_bundle.mjs  # face runtime, loaded only when faces are needed
vendor/mediapipe/wasm/vision_wasm_internal.js
vendor/mediapipe/wasm/vision_wasm_internal.wasm
vendor/mediapipe/LICENSE            # Apache-2.0, keep with the files
models/face_landmarker.task         # face models, loaded with the runtime
models/selfie_segmenter.tflite
LICENSE  THIRD_PARTY_NOTICES.md  VERSION
index.html  feedback.js             # optional: standalone page and its ?feedback=1 toolbar
```

### `mount(element, options) → app`

```js
mount(element, {
  layout: 'passport-us',      // layout id from the table above
  sheet: '4x6',               // '4x6' | '5x7' | 'letter' | 'a4'
  orientation: 'portrait',    // 'portrait' | 'landscape'
  cutLines: true,             // draw 1 px #bbb cut lines
  rows: 2, cols: 2,           // used by the 'grid' layout (1–12)
  contactRows: 4, contactCols: 4, // contact grid (1–12)
  captions: false,            // print source filename under contact photos
  mosaicRows: 2, mosaicCols: 2, // poster tiles (1–6); uses 4x6 portrait
  autoCrop: false,            // other layouts: keep every face inside the cell
  guides: true,               // passport layouts: crown/eye/chin guide lines
                              // on the preview (never in the download)
  assetBase: undefined,       // URL of the directory that holds vendor/ and
                              // models/; default: the directory of photosheet.js
  persist: true,              // remember layout choices in localStorage
});
```

Every option is optional. An option you pass wins over the visitor's
remembered choice; options you omit fall back to the remembered choice, then
to the defaults shown. Invalid ids throw.

`assetBase` matters only if you move `vendor/` and `models/` away from
`photosheet.js`; it may be absolute or relative to the page (`'./'`,
`'/static/photosheet/'`). The face runtime is loaded with a dynamic
`import()` and WebAssembly from that location, so a Content Security Policy
must allow `script-src 'self' 'wasm-unsafe-eval'` for it.

The returned `app` has:

| Member | Description |
| --- | --- |
| `app.set(options)` | Change any of the options above (except `assetBase`/`persist`). |
| `app.load(files)` | Load `File`/`Blob` objects, as from an `<input type=file>`. Returns a promise. |
| `app.exportBlob()` | Promise of the 300-DPI JPEG `Blob` of the current sheet. |
| `app.exportBlobs()` | Promise of all page/tile JPEG `Blob`s in page order. |
| `app.print()` | Open the true-size print view and the print dialog. |
| `app.state` | Current settings, photo sizes and crops, cell rectangles, and per photo `face` (`null` until analysed: `{ available, faces, warnings, metrics }`, where `warnings` are codes such as `'background-grey'` and `metrics` the placed head height and eye line in cell px). No image data. |
| `app.destroy()` | Remove the UI, listeners and decoded photos from the element. |

photosheet renders its UI and a `<style>` element inside `element` and scopes
all styles under `.photosheet`. The host page owns everything around it. The
only time photosheet touches the rest of the page is during Print: it appends a
`.photosheet-print` element to `<body>` and hides the page's other content for
the print, then removes both on `afterprint`.

Pure modules (`layouts.js`, `geometry.js`, `jfif.js`, `face/crop.js`,
`face/warnings.js`) have no DOM dependency and can be imported on their own,
e.g. `computeCells(sheet, layout, orientation)`, `setJfifDensity(bytes, 300)`
or `passportCrop(img, cell, points, faceRule(getLayout('passport-us')))`.

## Development

Requires Node 20+.

```sh
npm ci
npm run vendor          # copy pinned heic2any and MediaPipe into vendor/; fetch
                        # the pinned models into models/ (SHA-256 checked)
npm test                # unit tests: node --test tests/unit
npx playwright install chromium && npm run test:e2e   # e2e with a local browser
```

The e2e suite starts `scripts/serve.mjs` on `127.0.0.1:4173` and checks the
downloaded JPEG itself (pixel size, JFIF density bytes, cell placement by
sampling synthetic test images), EXIF orientation, HEIC decoding, the print
view's `@page` size and physical image size (including a PDF printed by
Chromium), pan/zoom, and that no request leaves the page's origin. The face
specs load public-domain portraits (`tests/fixtures/SOURCES.md`) with small
colour markers painted at hand-measured crown, eye and chin points, and
measure where those markers land in the downloaded JPEG (chin-to-crown must
be 356 ± 12 px in a 600 px US cell). Other specs block the face runtime so
they stay fast.

To use a remote Playwright 1.59 server instead of a local browser:

```sh
PW_TEST_CONNECT_WS_ENDPOINT=ws://<host>:3001/ \
PW_TEST_CONNECT_EXPOSE_NETWORK='<loopback>' npx playwright test
```

The HEIC fixture is synthetic; regenerate it with
`node tests/fixtures/make-heic.mjs` (needs libheif's `heif-enc`). Never add a
real person's photo to the repository.

### Releasing

```sh
node scripts/release.mjs 0.3.0     # sets VERSION everywhere and rebuilds dist/
node scripts/release.mjs --check   # fails if dist/ is stale
git commit … && git tag v0.3.0
```

`dist/` is committed so a consumer can vendor it straight from a tag.

## Licence

MIT. See [LICENSE](LICENSE). Third-party files and their licences are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
