// Entry point so `node --test tests/unit` (a directory) runs every unit test:
// Node resolves the directory to this file, which loads each *.test.js.
import { readdir } from 'node:fs/promises';

const dir = new URL('./', import.meta.url);
for (const name of (await readdir(dir)).filter((n) => n.endsWith('.test.js')).sort()) {
  await import(new URL(name, dir).href);
}
