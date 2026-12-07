// Copies the baked site data (../data/baked/*.json) into public/data, where the app loads it from.
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const from = path.resolve(here, '..', '..', 'data', 'baked');
const to = path.resolve(here, '..', 'public', 'data');
const required = ['zone', 'neighbours', 'roads', 'buildings', 'stations', 'road_areas', 'meta'].map((n) => `${n}.json`);

const present = new Set(await readdir(from));
const missing = required.filter((f) => !present.has(f));
if (missing.length) {
  console.error(`Missing in ${from}: ${missing.join(', ')}. Run node scripts/bake-data.mjs from the project folder first.`);
  process.exit(1);
}
await mkdir(to, { recursive: true });
for (const f of required) await copyFile(path.join(from, f), path.join(to, f));
console.log(`Copied ${required.length} files to ${to}`);
