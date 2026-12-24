/**
 * Stamps sw.js with the list of files to keep offline and a version hashed from their contents.
 * Vercel runs it on every deploy (vercel.json). Any changed file gives a new version,
 * which is what makes the update icon appear. New game folders are picked up automatically.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
const SKIP = new Set(['sw.js', 'scripts', 'node_modules', 'vercel.json', 'package.json', 'package-lock.json']);
const ASSET = /\.(html|css|js|mjs|json|webmanifest|png|jpe?g|webp|svg|gif|woff2?|mp3|m4a|ogg|wav|glb|gltf|wasm)$/i;
const STAMP = /\/\* stamp:start \*\/[\s\S]*?\/\* stamp:end \*\//;

async function list(dir = '') {
  const entries = await readdir(new URL(dir, ROOT), { withFileTypes: true });
  const found = await Promise.all(entries.map((e) => {
    if (e.name.startsWith('.') || (!dir && (SKIP.has(e.name) || e.name.startsWith('ElevenLabs_')))) return [];   // raw voice downloads aren't part of the site
    if (e.isDirectory()) return list(`${dir}${e.name}/`);
    return ASSET.test(e.name) ? [dir + e.name] : [];
  }));
  return found.flat().sort();
}

const files = await list();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update('\0').update(await readFile(new URL(f.split('/').map(encodeURIComponent).join('/'), ROOT)));
const version = hash.digest('hex').slice(0, 12);

const swUrl = new URL('sw.js', ROOT);
const source = await readFile(swUrl, 'utf8');
if (!STAMP.test(source)) throw new Error(`No stamp markers in ${fileURLToPath(swUrl)}`);
const stamp = `/* stamp:start */\nconst VERSION = '${version}';\nconst FILES = ${JSON.stringify(files, null, 2)};\n/* stamp:end */`;
await writeFile(swUrl, source.replace(STAMP, () => stamp));
console.log(`sw.js: version ${version}, ${files.length} files`);
