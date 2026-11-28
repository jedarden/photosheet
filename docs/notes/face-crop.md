# Face-aware crop (v0.2): decisions and measurements

## Runtime and model choice

Measured on 2026-11-28 (`@mediapipe/tasks-vision` from npm, models from
`storage.googleapis.com/mediapipe-models`). Sizes in bytes as stored, and gzip
`-9` for the transfer size a static host would serve:

| File | Raw | gzip |
| --- | --- | --- |
| tasks-vision 1.2.3 `vision_wasm_internal.wasm` | 14.67 MB | 4.15 MB |
| tasks-vision 1.2.3 `vision_bundle.mjs` + `vision_wasm_internal.js` | 0.49 MB | 0.13 MB |
| **tasks-vision 0.10.35 `vision_wasm_internal.wasm`** (shipped) | 11.15 MB | 3.28 MB |
| **tasks-vision 0.10.35 `vision_bundle.mjs` + `vision_wasm_internal.js`** (shipped) | 0.46 MB | 0.12 MB |
| **`face_landmarker.task`** (float16/1, shipped) | 3.76 MB | 3.33 MB |
| `selfie_multiclass_256x256.tflite` (float32/1) | 16.37 MB | 15.13 MB |
| **`selfie_segmenter.tflite`** (float16/1, binary person mask, shipped) | 0.25 MB | 0.21 MB |

Options compared (runtime at 1.2.3, as first measured):

| Option | Models | Raw | gzip | Crown | Background |
| --- | --- | --- | --- | --- | --- |
| A (plan as first written) | landmarker + multiclass | 35.3 MB | 22.7 MB | topmost hair/face-skin pixel | background class |
| **B (chosen)** | landmarker + selfie segmenter | 19.2 MB | 7.8 MB | topmost person pixel above the face | non-person pixels |
| C | landmarker only | 18.9 MB | 7.6 MB | proportional estimate only | none (no mask) |

The coordinator chose **B** (2026-11-28) and lifted the 15 MB gate for it. The
person mask's top above the face is the crown for every photo without a hat;
the multiclass model's hair class adds nothing for the crown and costs 16 MB.

**Runtime version: 0.10.35, not 1.2.3.** tasks-vision 1.x (checked: 1.0.0 and
1.2.3) contains a usage-metrics logger that, once a task has run, posts to
`https://odml.pa.googleapis.com/v1/log` every 60 s and on `close()`, and
the package README says so ("MediaPipe Tasks APIs send metrics about the
performance and utilization of the APIs in your app to Google"). That would
break photosheet's no-third-party-request rule, so 0.10.35 (2026-04-27, the
last release without the logger, unmodified) is vendored instead. It is also
smaller: shipped total **15.62 MB raw, about 6.9 MB gzip**. `scripts/vendor.mjs`
refuses a bundle containing the endpoint and `tests/unit/vendor.test.js`
checks the vendored files. Only the SIMD wasm build is shipped (every browser
with wasm SIMD: Chrome 91+, Firefox 89+, Safari 16.4+); where it cannot run,
the app falls back to the centre crop with a "Face detection could not run
here" notice.

Largest single file: 11.15 MB, under the 25 MiB per-file limit of Cloudflare
Pages; `scripts/release.mjs` refuses to build `dist/` with any file over
25 MiB.

Feasibility on the bench headless Chromium (CPU delegate, XNNPACK): landmarker
initialisation 2.0 s, segmenter 2.8 s (first load, including transfer over
the tailnet), detection about 200 ms and segmentation about 60–600 ms per
photo.

## Pipeline

1. The photo (already upright, at most 4096 px) is scaled to 1024 px on the
   long edge for the models.
2. Face Landmarker (up to 5 faces, blendshapes, transformation matrices):
   iris centres (landmarks 468/473) are the eyes, landmark 152 the chin,
   landmark 10 the forehead start of the crown search; roll from the eye line;
   yaw from the facial transformation matrix (`atan2(m[8], m[10])`); eye blink
   from the `eyeBlinkLeft/Right` blendshapes. Faces under 35 % of the largest
   face's height are ignored.
3. Crown: the selfie segmenter is run a second time on a head-sized crop of
   the full-resolution photo (1.7 estimated head heights square, at most
   512 px) because the whole-photo mask comes from a 256 px model and its edge
   is several photo pixels soft. From the forehead the search walks up,
   perpendicular to the eye line, along 11 columns across the middle half of
   the face, and takes the second-highest top of the person region. That
   crown is used unless it lies below 0.8 of the proportional estimate (crown
   = 2.1 eye-to-chin distances above the chin, calibrated on six portraits),
   which means the mask missed light hair. A mask that reaches the top edge of
   the photo also falls back to the estimate.
4. Hats: a mask crown more than 1.3 times the estimated head height raises
   "the top of the head is unclear (a hat or very full hair?)". This is a
   known limitation: the segmenter cannot tell a hat from hair, and the US
   rule measures to the top of the head including hair, so the mask crown is
   still used; the user checks the crown guide line and adjusts by hand.
5. Background: luma mean and standard deviation of confident background
   pixels (mask < 0.1) inside the region a passport crop of that face shows.

Calibration on the fixture portraits plus three tighter portraits that were
not committed (they cannot make a full 2 × 2 crop). Detected head height
(chin landmark to mask crown) against the hand-measured one: +1.0 %, +1.2 %,
−1.7 %, −2.5 %, +1.4 %, −0.3 % (target tolerance ±3.4 %, i.e. ±12 of
356 px). Before the head-crop refinement the grey-background portrait was
+4.6 % (a bald head on a dark backdrop).

## Crop rule (`src/face/crop.js`)

- Level the eyes: rotation = −roll. The cell is drawn through a rotation, not
  a retouch; pixels are only resampled.
- Scale so chin-to-crown, measured perpendicular to the eye line, is the
  layout's target: 1 3/16 in = 356.25 px for `passport-us`.
- Eye line at the target height above the cell bottom (1 1/4 in = 375 px for
  `passport-us`, the middle of the 1 1/8–1 3/8 in band), moved down within
  the band if the crown would come closer than 4 % of the cell height to the
  top.
- Centre the face midline (halfway between the eye midpoint and the chin,
  along the eye line).
- Clamp so the whole rotated cell stays on the photo (zoom in if the photo is
  too small). "Not enough photo around the head" is raised when the clamp had
  to zoom in, pushed the eye line out of its band, or moved the face sideways
  by more than 5 % of the cell width; a nudge of a few pixels is not reported.
- Low resolution: more than one cell pixel per photo pixel at the final zoom.
- No face, several faces, or models that fail to load: centre crop plus a
  notice. Pan/zoom always remains available; Reset returns to the face crop.
- The photo is never altered: no background replacement, no retouching
  (out of scope; the US State Department rejects altered photos).

Non-passport layouts with "Keep faces in frame" on use `faceSafeCrop`: the
cover fit, moved from the centre only as far as needed to keep every face box
(crown to chin, padded by 10 % of the tallest face) inside the cell.

## Warning thresholds (`src/face/warnings.js`)

| Warning | Rule |
| --- | --- |
| eyes closed | either blink blendshape > 0.5 (open eyes measured 0.04–0.25) |
| head turned | abs(yaw) > 15° (frontal fixtures 0.7–7.7°, three-quarter fixture 19.6°) |
| background grey (US, white rule) | background luma < 205 (white studio 255, grey backdrop 54, cream curtain 191) |
| background dark (35 × 45, light rule) | background luma < 150 |
| background not plain | luma standard deviation > 30 (plain backdrop with lighting falloff 19–22, cluttered room 69) |
| top of head unclear | mask head height > 1.3 × estimate |

## 35 × 45 mm layout (`passport-35x45`)

Source: HM Passport Office, *Photographic standards*, "photo standards
accessible", <https://www.gov.uk/government/publications/photographic-standards/photo-standards-accessible>
(read 2026-11-28), and <https://www.gov.uk/photos-for-passports/photo-requirements>:

- printed photo 45 mm high × 35 mm wide (section 4.3);
- "between 29 mm and 34mm from the crown (top) of head to the bottom of chin"
  (section 4.3);
- eyes in "the top 40% to 70% of the photo (vertical eye band)" (section 3.3),
  i.e. 13.5–27 mm above the bottom;
- "any plain background that is any light colour", including light grey
  (section 3.1).

Decision: the layout uses these UK rules. Target head height 31.5 mm (the
middle of 29–34 mm, 372 px); eye line target 45 % from the top (24.75 mm above
the bottom), inside the allowed band and leaving room above the crown; the
background check warns only on a dark background (light grey is allowed). Other
35 × 45 mm countries differ (e.g. Schengen states commonly use 32–36 mm); a
user of those rules adjusts with pan/zoom. Per-country rules stay deferred in
the plan.

US values (`passport-us`) are from the plan, which follows the US Department
of State photo requirements (<https://travel.state.gov/content/travel/en/passports/how-apply/photos.html>):
head 1–1 3/8 in chin to top of head, eyes 1 1/8–1 3/8 in from the bottom,
plain white or off-white background, no digital alteration.

## Test fixtures

Tight head-and-shoulders portraits cannot make a full 2 × 2 crop: with the
head at 356 of 600 px the cell is 1.69 head heights wide and needs about 0.17
head heights above the crown and 0.53 below the chin. The committed portraits
were chosen for room (see `tests/fixtures/SOURCES.md`). The turned-head
fixture is too narrow and is used for warnings only. No eyes-closed fixture
was found under CC0/public domain; that warning is covered by unit tests on
the threshold.
