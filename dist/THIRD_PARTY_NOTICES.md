# Third-party notices

photosheet is MIT-licensed (see [LICENSE](LICENSE)). It ships the third-party
files below, vendored at pinned versions and served from the same origin as
the app; nothing is loaded from a CDN at runtime.

## Vendored files

| File (repo and `dist/`) | Project and version | Licence | Copyright |
| --- | --- | --- | --- |
| `vendor/heic2any/heic2any.min.js` | [heic2any](https://github.com/alexcorvi/heic2any) 0.0.4 (npm `heic2any@0.0.4`, file `dist/heic2any.min.js`, unmodified) | MIT | © 2020 Alex Corvi |
| `vendor/heic2any/LICENSE.md` | heic2any's licence text, copied verbatim | — | — |
| `vendor/mediapipe/vision_bundle.mjs` | [MediaPipe Tasks Vision](https://github.com/google-ai-edge/mediapipe) 0.10.35 (npm `@mediapipe/tasks-vision@0.10.35`, file `vision_bundle.mjs`, unmodified) | Apache-2.0 | © The MediaPipe Authors (Google LLC) |
| `vendor/mediapipe/wasm/vision_wasm_internal.js` | same package, file `wasm/vision_wasm_internal.js`, unmodified | Apache-2.0 | © The MediaPipe Authors (Google LLC) |
| `vendor/mediapipe/wasm/vision_wasm_internal.wasm` | same package, file `wasm/vision_wasm_internal.wasm`, unmodified (also contains TensorFlow Lite and XNNPACK, Apache-2.0 / BSD-3-Clause) | Apache-2.0 | © The MediaPipe Authors (Google LLC) |
| `vendor/mediapipe/LICENSE` | Apache License 2.0 text from <https://www.apache.org/licenses/LICENSE-2.0.txt> (the npm package ships none) | — | — |
| `models/face_landmarker.task` | MediaPipe Face Landmarker, float16, version 1: <https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task>, SHA-256 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`, 3 758 596 bytes, unmodified | Apache-2.0 (model card) | © Google LLC |
| `models/selfie_segmenter.tflite` | MediaPipe Selfie Segmenter (square), float16, version 1: <https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite>, SHA-256 `191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b`, 249 537 bytes, unmodified | Apache-2.0 (model card) | © Google LLC |

`heic2any.min.js` is a single bundle that also contains:

- **libheif**, with its HEVC decoder **libde265**, compiled to JavaScript with
  Emscripten — LGPL-3.0, © struktur AG and the libheif/libde265 contributors.
  Source: <https://github.com/strukturag/libheif>,
  <https://github.com/strukturag/libde265>. photosheet uses the bundle
  unmodified as a separate file that is loaded only when a HEIC/HEIF photo
  cannot be decoded natively; you may replace `vendor/heic2any/heic2any.min.js`
  with your own build of heic2any/libheif (rebuild from the sources above) and
  photosheet will use it. The LGPL-3.0 text is at
  <https://www.gnu.org/licenses/lgpl-3.0.txt>.
- **gifshot** 0.4.5 — MIT, © 2017 Yahoo Inc. The minified bundle carries no
  copyright header, so gifshot's licence (`LICENSE.txt` of npm
  `gifshot@0.4.5`) is reproduced below. photosheet never calls its GIF
  features.

`scripts/vendor.mjs` copies the heic2any and MediaPipe files from
`node_modules/` after `npm ci` and refuses to run if the installed version
differs from the pin. It downloads each model once from the URL above and
refuses it unless the SHA-256 matches; `node scripts/vendor.mjs --check`
verifies `vendor/` and `models/` without writing.

MediaPipe Tasks Vision is pinned to 0.10.35 on purpose: releases from 1.0.0
on include a usage-metrics logger that posts to a Google endpoint
(`odml.pa.googleapis.com`), which photosheet must never contact. The vendor
script refuses a bundle containing that endpoint, and a unit test checks the
vendored files. The face runtime and models are loaded only for passport
layouts or when "Keep faces in frame" is on, from the same origin as the app,
and run entirely on the device.

### gifshot licence (inside `vendor/heic2any/heic2any.min.js`)

```
Copyrights for code authored by Yahoo Inc. is licensed under the following terms:
MIT License
Copyright  2017 Yahoo Inc.
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

## Development-only (not distributed)

These are `devDependencies` used by the test suite and are not part of
`dist/`: `@playwright/test` 1.59.1 (Apache-2.0), `jpeg-js` 0.4.4
(BSD-3-Clause). `@mediapipe/tasks-vision` and `heic2any` are also
`devDependencies`, but only as the source `scripts/vendor.mjs` copies from.

## Feedback toolbar (standalone page, `?feedback=1` only)

The standalone `index.html` can show the
[Agentation](https://github.com/benjitaylor/agentation) feedback toolbar when
opened with `?feedback=1`. Only then does the browser fetch `agentation@3.1.2`
(PolyForm-Shield-1.0.0) and `react`/`react-dom@18.3.1` (MIT) from esm.sh. They
are not vendored, not part of the `mount()` library, and never loaded without
that query parameter.

## Test fixtures

`tests/fixtures/quadrants.heic` is a synthetic image (coloured quadrants and a
square marker) generated by `tests/fixtures/make-heic.mjs`. The face fixtures
(`tests/fixtures/portrait-*.jpg`, `no-face-ricelake.jpg`) are CC0 or US
federal public-domain photos from Wikimedia Commons. Sources, authors and
licences are in [tests/fixtures/SOURCES.md](tests/fixtures/SOURCES.md). Test
fixtures are not part of `dist/`.
