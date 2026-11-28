// Copy pinned third-party runtime files from node_modules into vendor/, and
// fetch the pinned face models into models/ (verified by SHA-256).
// Run after `npm ci` whenever a vendored dependency or model pin changes, then
// update THIRD_PARTY_NOTICES.md. Never load any of these from a CDN at runtime.
//
//   node scripts/vendor.mjs            copy vendor files; download a model only
//                                      if it is missing or its hash is wrong
//   node scripts/vendor.mjs --check    verify vendor/ and models/ without writing
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

const VENDORED = [
  {
    pkg: 'heic2any',
    version: '0.0.4',
    files: [
      ['dist/heic2any.min.js', 'vendor/heic2any/heic2any.min.js'],
      ['LICENSE.md', 'vendor/heic2any/LICENSE.md'],
    ],
  },
  {
    // 0.10.35 is the last release without the usage-metrics logger that
    // 1.x posts to a Google endpoint; see docs/notes/face-crop.md.
    pkg: '@mediapipe/tasks-vision',
    version: '0.10.35',
    files: [
      ['vision_bundle.mjs', 'vendor/mediapipe/vision_bundle.mjs'],
      ['wasm/vision_wasm_internal.js', 'vendor/mediapipe/wasm/vision_wasm_internal.js'],
      ['wasm/vision_wasm_internal.wasm', 'vendor/mediapipe/wasm/vision_wasm_internal.wasm'],
    ],
    // The npm package ships no licence file; vendor/mediapipe/LICENSE is the
    // Apache-2.0 text from https://www.apache.org/licenses/LICENSE-2.0.txt.
    keep: ['vendor/mediapipe/LICENSE'],
    // The 1.x metrics endpoint; protobuf type URLs (type.googleapis.com/...)
    // are names, not requests, so they are allowed.
    forbid: ['odml.pa.googleapis.com', 'sendBeacon'],
  },
];

// Pinned MediaPipe models (Apache-2.0, see their model cards).
export const MODELS = [
  {
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    to: 'models/face_landmarker.task',
    sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  },
  {
    url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
    to: 'models/selfie_segmenter.tflite',
    sha256: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
  },
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
let failed = false;
const fail = (msg) => { console.error(msg); failed = true; };

for (const { pkg, version, files, keep = [], forbid = [] } of VENDORED) {
  const meta = JSON.parse(await readFile(join(repo, 'node_modules', pkg, 'package.json'), 'utf8'));
  if (meta.version !== version) {
    throw new Error(`${pkg}: installed ${meta.version}, pinned ${version}; run npm ci`);
  }
  for (const [from, to] of files) {
    const src = await readFile(join(repo, 'node_modules', pkg, from));
    for (const s of forbid) {
      if (src.includes(s)) fail(`${pkg}/${from} contains "${s}"; refusing to vendor it`);
    }
    if (check) {
      let cur = null;
      try { cur = await readFile(join(repo, to)); } catch { /* missing */ }
      if (!cur || !cur.equals(src)) fail(`${to} differs from ${pkg}@${version}/${from}`);
      continue;
    }
    await mkdir(dirname(join(repo, to)), { recursive: true });
    await copyFile(join(repo, 'node_modules', pkg, from), join(repo, to));
    console.log(`${pkg}@${version}: ${from} -> ${to}`);
  }
  for (const k of keep) {
    try { await readFile(join(repo, k)); } catch { fail(`${k} is missing (committed by hand, see the comment above)`); }
  }
}

for (const m of MODELS) {
  const path = join(repo, m.to);
  let buf = null;
  try { buf = await readFile(path); } catch { /* missing */ }
  if (buf && sha256(buf) === m.sha256) {
    console.log(`${m.to}: sha256 ok`);
    continue;
  }
  if (check) {
    fail(`${m.to}: ${buf ? 'sha256 mismatch' : 'missing'}`);
    continue;
  }
  const res = await fetch(m.url);
  if (!res.ok) throw new Error(`${m.url}: HTTP ${res.status}`);
  buf = Buffer.from(await res.arrayBuffer());
  if (sha256(buf) !== m.sha256) throw new Error(`${m.url}: sha256 ${sha256(buf)}, pinned ${m.sha256}`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buf);
  console.log(`${m.url} -> ${m.to} (sha256 ok)`);
}

if (failed) process.exitCode = 1;
