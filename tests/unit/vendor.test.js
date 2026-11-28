// The vendored face runtime and models are the pinned, verified files, and
// the runtime contains no usage-metrics endpoint (MediaPipe Tasks 1.x posts
// metrics to a Google host; 0.10.35 does not have that code).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { MEDIAPIPE } from '../../src/face/analyze.js';

const repo = new URL('../../', import.meta.url);
const read = (p) => readFile(new URL(p, repo));

test('pinned models match their SHA-256', async () => {
  const pins = {
    [MEDIAPIPE.landmarker]: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
    [MEDIAPIPE.segmenter]: '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b',
  };
  for (const [path, sha] of Object.entries(pins)) {
    assert.equal(createHash('sha256').update(await read(path)).digest('hex'), sha, path);
  }
});

test('vendored MediaPipe has every runtime file and no metrics endpoint', async () => {
  for (const p of [MEDIAPIPE.bundle, MEDIAPIPE.wasmLoader, MEDIAPIPE.wasmBinary, 'vendor/mediapipe/LICENSE']) {
    assert.ok((await stat(new URL(p, repo))).size > 0, p);
  }
  for (const p of [MEDIAPIPE.bundle, MEDIAPIPE.wasmLoader]) {
    const text = (await read(p)).toString('utf8');
    assert.ok(!text.includes('odml.pa.googleapis.com'), `${p} has the metrics endpoint`);
    assert.ok(!/sendBeacon/.test(text), `${p} uses sendBeacon`);
  }
  assert.match((await read('vendor/mediapipe/LICENSE')).toString('utf8'), /Apache License\s+Version 2\.0/);
});
