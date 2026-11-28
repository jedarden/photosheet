# Test fixture sources

| File | Source | Licence |
| --- | --- | --- |
| `quadrants.heic` | Synthetic. Generated on 2026-11-28 by `node tests/fixtures/make-heic.mjs` with libheif 1.23.5 `heif-enc` (x265 encoder, `-q 90`). 320×400 px: red / green / blue / yellow quadrants (top-left, top-right, bottom-left, bottom-right) with a 40×40 black square at the centre. No photograph of any person. | Created for this repo; MIT with the rest of photosheet. |
| `portrait-white-krischok.jpg` | [File:Annegret Krischok IMG 6105 edit.jpg](https://commons.wikimedia.org/wiki/File:Annegret_Krischok_IMG_6105_edit.jpg) by Christoph Braun, Wikimedia Commons ([original](https://upload.wikimedia.org/wikipedia/commons/2/2e/Annegret_Krischok_IMG_6105_edit.jpg), 3744×4897, SHA-1 `a854805bb562dd946286ca4a3363ceb8037d31dc`). Downscaled ×0.32673 to 1223×1600 (Lanczos, JPEG q92, no EXIF). Plain white studio background. | CC0 1.0 (public domain dedication) |
| `portrait-grey-glover.jpg` | [File:Victor J. Glover in 2018.jpg](https://commons.wikimedia.org/wiki/File:Victor_J._Glover_in_2018.jpg), NASA photo by Robert Markowitz ([original](https://upload.wikimedia.org/wikipedia/commons/4/4d/Victor_J._Glover_in_2018.jpg), 4500×6000, SHA-1 `fd4174b5bec2a8dd8bc1bef697da5f329e09f6b1`). Downscaled ×0.26667 to 1200×1600. Dark-to-mid grey backdrop. | Public domain (work of NASA, a US federal agency) |
| `portrait-turned-kelley.jpg` | [File:Stephanie Kelley - Coast Guard.jpg](https://commons.wikimedia.org/wiki/File:Stephanie_Kelley_-_Coast_Guard.jpg), U.S. Department of Defense / U.S. Coast Guard, ID 000814-C-0000M-001 ([original](https://upload.wikimedia.org/wikipedia/commons/9/9c/Stephanie_Kelley_-_Coast_Guard.jpg), 1198×1798, SHA-1 `a91e76bc1dbfd117dfabab37548b871e12fa9201`). Downscaled ×0.88988 to 1066×1600. Head turned about three-quarters, cream curtain. | Public domain (work of the US federal government) |
| `no-face-ricelake.jpg` | [File:Rice Lake National Wildlife Refuge (19718178872).jpg](https://commons.wikimedia.org/wiki/File:Rice_Lake_National_Wildlife_Refuge_(19718178872).jpg), U.S. Fish and Wildlife Service, Midwest Region ([original](https://upload.wikimedia.org/wikipedia/commons/5/54/Rice_Lake_National_Wildlife_Refuge_%2819718178872%29.jpg), 1760×1168, SHA-1 `11075fbfc18adab9b1871ba9cedafe262dd3b449`). Downscaled ×0.90909 to 1600×1062. Forest, no people. | Public domain (work of the US federal government) |

SHA-256 of the committed files:

```
10ba8bbe7054e09779a3629974dfbfea635e7562ec0272a5e64745313370e7c3  portrait-white-krischok.jpg
1e90a19e6ab17720ce238c17638eda7de52acbfc5717cca9b75649fbb72cd507  portrait-grey-glover.jpg
8e1d8e776a9e5d43e2aedc4536d1e1e955c834b29e7fe95dea9a3e68e59f4ab8  portrait-turned-kelley.jpg
41169b34ffc0f4f970840b99f457cf3756dd42ee6ffea0c82c090c12cb68f373  no-face-ricelake.jpg
```

## Hand-measured points

Measured by eye on 2–4× gridded zoom crops of the committed files,
independently of any face model. Values (with uncertainty) are in
[`faces.js`](faces.js), which the e2e suite reads:

| File | Crown (top of head) | Chin (lowest point) | Eye centres | Head height |
| --- | --- | --- | --- | --- |
| `portrait-white-krischok.jpg` | (640, 222) ±4 | (650, 861) ±4 | (544, 551), (714, 531) ±2 | 639 px |
| `portrait-grey-glover.jpg` | (635, 108) ±3 | (640, 524) ±6 | (575, 296), (697, 296) ±2 | 416 px |
| `portrait-turned-kelley.jpg` | (545, 196) ±3 | (445, 881) ±5 | (382, 557), (550, 565) ±2 | 685 px |

The portraits are of people whose photos were released into the public domain
(CC0 or US federal government works); they are used only as test inputs and
are not distributed in `dist/`. All other test images are drawn on a canvas
inside the e2e tests at run time (`tests/e2e/helpers.js`). Never commit a
private photo as a fixture.
