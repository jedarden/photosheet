// Build the distributable dist/ that consumers vendor from a release tag.
//
//   node scripts/release.mjs            rebuild dist/ at the current VERSION
//   node scripts/release.mjs 0.3.0      set VERSION (file, package.json,
//                                       src/photosheet.js) and rebuild dist/
//   node scripts/release.mjs --check    exit 1 if dist/ is not what a rebuild
//                                       would produce (run before tagging)
//
// dist/ = src/ (flattened, so the default assetBase -- the module's own
// directory -- finds vendor/ next to photosheet.js), vendor/, models/ when
// present, a standalone index.html + feedback.js, VERSION, LICENSE and
// THIRD_PARTY_NOTICES.md.
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => join(repo, ...p);
const SEMVER = /^\d+\.\d+\.\d+$/;
// Cloudflare Pages (the hosted instance) refuses any single file over 25 MiB.
const MAX_FILE_BYTES = 25 * 1024 * 1024;

async function exists(p) {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function setVersion(version) {
  if (!SEMVER.test(version)) throw new Error(`not a semver version: ${version}`);
  await writeFile(at('VERSION'), `${version}\n`);
  const pkg = JSON.parse(await readFile(at('package.json'), 'utf8'));
  pkg.version = version;
  await writeFile(at('package.json'), `${JSON.stringify(pkg, null, 2)}\n`);
  const main = await readFile(at('src/photosheet.js'), 'utf8');
  await writeFile(at('src/photosheet.js'),
    main.replace(/export const VERSION = '[^']*';/, `export const VERSION = '${version}';`));
}

async function checkVersion() {
  const version = (await readFile(at('VERSION'), 'utf8')).trim();
  if (!SEMVER.test(version)) throw new Error(`VERSION is not semver: "${version}"`);
  const pkg = JSON.parse(await readFile(at('package.json'), 'utf8'));
  const main = await readFile(at('src/photosheet.js'), 'utf8');
  const inSrc = /export const VERSION = '([^']*)';/.exec(main)?.[1];
  if (pkg.version !== version || inSrc !== version) {
    throw new Error(`version mismatch: VERSION ${version}, package.json ${pkg.version}, src ${inSrc}`);
  }
  return version;
}

async function build(out, version) {
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(at('src'), out, { recursive: true });
  await cp(at('vendor'), join(out, 'vendor'), { recursive: true });
  if (await exists(at('models'))) await cp(at('models'), join(out, 'models'), { recursive: true });
  const html = (await readFile(at('index.html'), 'utf8'))
    .replace("import { mount } from './src/photosheet.js';", "import { mount } from './photosheet.js';")
    .replace("{ assetBase: './' }", '{}');
  if (!html.includes("from './photosheet.js'") || html.includes('assetBase')) {
    throw new Error('index.html changed shape; update the dist rewrite in scripts/release.mjs');
  }
  await writeFile(join(out, 'index.html'), html);
  await cp(at('feedback.js'), join(out, 'feedback.js'));
  await cp(at('LICENSE'), join(out, 'LICENSE'));
  await cp(at('THIRD_PARTY_NOTICES.md'), join(out, 'THIRD_PARTY_NOTICES.md'));
  await writeFile(join(out, 'VERSION'), `${version}\n`);
  for (const f of await listFiles(out)) {
    const { size } = await stat(join(out, f));
    if (size > MAX_FILE_BYTES) {
      throw new Error(`${f} is ${size} bytes, over the ${MAX_FILE_BYTES}-byte per-file limit of static hosts such as Cloudflare Pages`);
    }
  }
}

async function listFiles(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await listFiles(p, base));
    else out.push(relative(base, p));
  }
  return out.sort();
}

async function sameTree(a, b) {
  const fa = await listFiles(a);
  const fb = await listFiles(b);
  if (fa.join('\n') !== fb.join('\n')) return false;
  for (const f of fa) {
    const [x, y] = await Promise.all([readFile(join(a, f)), readFile(join(b, f))]);
    if (!x.equals(y)) return false;
  }
  return true;
}

const arg = process.argv[2];
if (arg === '--check') {
  const version = await checkVersion();
  const tmp = await mkdtemp(join(tmpdir(), 'photosheet-dist-'));
  try {
    await build(tmp, version);
    if (!(await exists(at('dist'))) || !(await sameTree(tmp, at('dist')))) {
      console.error('dist/ is stale: run `node scripts/release.mjs` and commit dist/');
      process.exitCode = 1;
    } else {
      console.log(`dist/ is current for ${version}`);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
} else {
  if (arg) await setVersion(arg);
  const version = await checkVersion();
  await build(at('dist'), version);
  console.log(`built dist/ for photosheet ${version}:`);
  let total = 0;
  for (const f of await listFiles(at('dist'))) {
    const { size } = await stat(at('dist', f));
    total += size;
    console.log(`  ${f}  ${size}`);
  }
  console.log(`total ${total} bytes; largest file limit ${MAX_FILE_BYTES}`);
}
