import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const require = createRequire(import.meta.url);
const output = resolve('public/code-runtime');
mkdirSync(output, { recursive: true });

// EdgeOne serves .mjs files as application/octet-stream, which browsers reject for module imports.
copyFileSync(require.resolve('pyodide/pyodide.mjs'), resolve(output, 'pyodide-browser.js'));
rmSync(resolve(output, 'pyodide.mjs'), { force: true });

for (const file of ['pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip']) {
  copyFileSync(require.resolve(`pyodide/${file}`), resolve(output, file));
}

const monaco = resolve('node_modules/monaco-editor');
copyFileSync(resolve(monaco, 'LICENSE'), resolve(output, 'MONACO-LICENSE.txt'));
copyFileSync(resolve(monaco, 'ThirdPartyNotices.txt'), resolve(output, 'MONACO-NOTICES.txt'));

const lock = JSON.parse(readFileSync(require.resolve('pyodide/pyodide-lock.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(require.resolve('pyodide/package.json'), 'utf8'));
const packages = {};
function include(name) {
  if (Object.hasOwn(packages, name)) return;
  const entry = lock.packages[name];
  if (!entry) throw new Error(`Python package is missing from the pinned Pyodide release: ${name}`);
  packages[name] = entry;
  entry.depends.forEach(include);
}
['numpy', 'pandas', 'sqlite3', 'lzma'].forEach(include);

const run = promisify(execFile);
await Promise.all(Object.values(packages).map(async entry => {
  const asset = resolve(output, entry.file_name);
  const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');
  if (existsSync(asset) && digest(asset) === entry.sha256) return;
  const partial = `${asset}.${process.pid}.partial`;
  try {
    await run('curl', ['--fail', '--silent', '--show-error', '--location', '--retry', '2', '--max-time', '120',
      `https://cdn.jsdelivr.net/pyodide/v${version}/full/${entry.file_name}`, '--output', partial]);
    if (digest(partial) !== entry.sha256) throw new Error(`Incorrect Pyodide package checksum: ${entry.file_name}`);
    renameSync(partial, asset);
  } finally {
    rmSync(partial, { force: true });
  }
}));
writeFileSync(resolve(output, 'pyodide-lock.json'), JSON.stringify({ info: lock.info, packages }));
