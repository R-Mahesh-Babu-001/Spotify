/* Runs after the build: smaller copies of text files, which the server sends to browsers that accept them. */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const brotli = promisify(brotliCompress);
const zip = promisify(gzip);
const folder = process.argv[2] ?? 'dist';
const files = (await readdir(folder, { recursive: true })).filter((name) =>
  /\.(js|css|html|svg|json|webmanifest)$/.test(name),
);
let before = 0;
let after = 0;
for (const name of files) {
  const file = path.join(folder, name);
  const content = await readFile(file);
  if (content.length < 1000) continue;
  const small = await brotli(content, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } });
  await Promise.all([writeFile(`${file}.br`, small), writeFile(`${file}.gz`, await zip(content, { level: 9 }))]);
  before += content.length;
  after += small.length;
}
console.log(`compressed ${files.length} files: ${Math.round(before / 1000)} KB → ${Math.round(after / 1000)} KB`);
