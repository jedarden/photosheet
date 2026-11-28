# photosheet

Lay out copies of your photos on a print sheet at exact sizes: six 2×2 passport
photos on one 4×6 print, four wallet photos, photo-booth strips, or any grid of
copies on 4×6, 5×7, US Letter or A4. Order the sheet as an ordinary 4×6 print
(or print a page at home) and cut it up.

Everything runs in your browser. Photos are never uploaded, never stored, and
the app makes no network request to any other site.

Version: 0.1.0 (see [VERSION](VERSION)). Plan: [docs/plan/plan.md](docs/plan/plan.md).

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
  | `grid` | sheet ÷ rows × columns | rows and columns 1–12 |
  | `border` | whole photo | uncropped, inside a 0.25 in white border |

  Cells are packed in a centred grid with as many as fit the sheet in the
  chosen orientation; spare space becomes an even white margin.
- **Photos:** JPEG, PNG, WebP, and HEIC/HEIF (iPhone). EXIF orientation is
  honoured. HEIC is decoded natively where the browser can (Safari) and
  otherwise by a vendored decoder that is loaded only when a HEIC file is
  chosen. Photos larger than 4096 px on the long edge are scaled down after
  decoding to keep phones responsive. Choosing several photos fills the cells
  in turn (on a strip: one photo per frame).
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

Only the layout choices (layout, sheet, orientation, cut lines, rows, columns)
are remembered, in `localStorage` under `photosheet:prefs`.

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
vendor/heic2any/heic2any.min.js     # loaded only for HEIC photos
vendor/heic2any/LICENSE.md          # licence, keep with the file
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
  assetBase: undefined,       // URL of the directory that holds vendor/;
                              // default: the directory of photosheet.js
  persist: true,              // remember layout choices in localStorage
});
```

Every option is optional. An option you pass wins over the visitor's
remembered choice; options you omit fall back to the remembered choice, then
to the defaults shown. Invalid ids throw.

`assetBase` matters only if you move `vendor/` away from `photosheet.js`; it
may be absolute or relative to the page (`'./'`, `'/static/photosheet/'`).

The returned `app` has:

| Member | Description |
| --- | --- |
| `app.set(options)` | Change any of the options above (except `assetBase`/`persist`). |
| `app.load(files)` | Load `File`/`Blob` objects, as from an `<input type=file>`. Returns a promise. |
| `app.exportBlob()` | Promise of the 300-DPI JPEG `Blob` of the current sheet. |
| `app.print()` | Open the true-size print view and the print dialog. |
| `app.state` | Current settings, photo sizes and crops, and cell rectangles (no image data). |
| `app.destroy()` | Remove the UI, listeners and decoded photos from the element. |

photosheet renders its UI and a `<style>` element inside `element` and scopes
all styles under `.photosheet`. The host page owns everything around it. The
only time photosheet touches the rest of the page is during Print: it appends a
`.photosheet-print` element to `<body>` and hides the page's other content for
the print, then removes both on `afterprint`.

Pure modules (`layouts.js`, `geometry.js`, `jfif.js`) have no DOM dependency
and can be imported on their own, e.g. `computeCells(sheet, layout,
orientation)` or `setJfifDensity(bytes, 300)`.

## Development

Requires Node 20+.

```sh
npm ci
npm run vendor          # copy pinned heic2any from node_modules into vendor/
npm test                # unit tests: node --test tests/unit
npx playwright install chromium && npm run test:e2e   # e2e with a local browser
```

The e2e suite starts `scripts/serve.mjs` on `127.0.0.1:4173` and checks the
downloaded JPEG itself (pixel size, JFIF density bytes, cell placement by
sampling synthetic test images), EXIF orientation, HEIC decoding, the print
view's `@page` size and physical image size (including a PDF printed by
Chromium), pan/zoom, and that no request leaves the page's origin.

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
node scripts/release.mjs 0.2.0     # sets VERSION everywhere and rebuilds dist/
node scripts/release.mjs --check   # fails if dist/ is stale
git commit … && git tag v0.2.0
```

`dist/` is committed so a consumer can vendor it straight from a tag.

## Licence

MIT. See [LICENSE](LICENSE). Third-party files and their licences are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
