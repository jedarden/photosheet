// Copy pinned third-party runtime files from node_modules into vendor/.
// Run after `npm install` whenever a vendored dependency's version changes,
// then update THIRD_PARTY_NOTICES.md. Never load these from a CDN.
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');

const VENDORED = [
  {
    pkg: 'heic2any',
    version: '0.0.4',
    files: [
      ['dist/heic2any.min.js', 'vendor/heic2any/heic2any.min.js'],
      ['LICENSE.md', 'vendor/heic2any/LICENSE.md'],
    ],
  },
];

for (const { pkg, version, files } of VENDORED) {
  const meta = JSON.parse(await readFile(join(repo, 'node_modules', pkg, 'package.json'), 'utf8'));
  if (meta.version !== version) {
    throw new Error(`${pkg}: installed ${meta.version}, pinned ${version}; run npm ci`);
  }
  for (const [from, to] of files) {
    await mkdir(dirname(join(repo, to)), { recursive: true });
    await copyFile(join(repo, 'node_modules', pkg, from), join(repo, to));
    console.log(`${pkg}@${version}: ${from} -> ${to}`);
  }
}
