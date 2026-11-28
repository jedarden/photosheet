# Test fixture sources

| File | Source | Licence |
| --- | --- | --- |
| `quadrants.heic` | Synthetic. Generated on 2026-11-28 by `node tests/fixtures/make-heic.mjs` with libheif 1.23.5 `heif-enc` (x265 encoder, `-q 90`). 320×400 px: red / green / blue / yellow quadrants (top-left, top-right, bottom-left, bottom-right) with a 40×40 black square at the centre. No photograph of any person. | Created for this repo; MIT with the rest of photosheet. |

All other test images are drawn on a canvas inside the e2e tests at run time
(`tests/e2e/helpers.js`). Never commit a real person's photo as a fixture.
