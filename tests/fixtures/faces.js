// Hand-measured points on the licence-clean face fixtures (see SOURCES.md),
// in px of the committed files (upright, no EXIF). Measured by eye on 2-4x
// gridded crops, independently of any face model:
//   crown = top of the solid hair/head outline (stray hairs ignored),
//   chin  = lowest point of the chin contour,
//   eyes  = pupil centres.
// passportWarnings = the warning codes expected on passport-us.
export const FACE_FIXTURES = [
  {
    file: 'portrait-white-krischok.jpg',
    size: [1223, 1600],
    crown: { x: 640, y: 222 }, // +-4
    chin: { x: 650, y: 861 }, // +-4
    eyes: [{ x: 544, y: 551 }, { x: 714, y: 531 }], // +-2; head rolled ~7 deg
    passportWarnings: [],
  },
  {
    file: 'portrait-grey-glover.jpg',
    size: [1200, 1600],
    crown: { x: 635, y: 108 }, // +-3
    chin: { x: 640, y: 524 }, // +-6 (low contrast against the neck shadow)
    eyes: [{ x: 575, y: 296 }, { x: 697, y: 296 }], // +-2
    passportWarnings: ['background-grey'],
  },
];

// Head turned about three-quarters, cream curtain behind, and too little
// photo either side of the head for a full 2 x 2 in crop (width 1.56 head
// heights): the crop is clamped, so it is used for warnings only.
export const TURNED_FIXTURE = {
  file: 'portrait-turned-kelley.jpg',
  size: [1066, 1600],
  crown: { x: 545, y: 196 }, // +-3
  chin: { x: 445, y: 881 }, // +-5
  eyes: [{ x: 382, y: 557 }, { x: 550, y: 565 }],
  passportWarnings: ['background-grey', 'crop-off-photo', 'head-turned'],
};

export const NO_FACE_FIXTURE = { file: 'no-face-ricelake.jpg', size: [1600, 1062] };
