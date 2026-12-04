import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { lowDisk, storeArgument, compactSource, removeGenerated } from './build-space.mjs';
process.chdir(realpathSync(process.cwd()));
const root = process.cwd();
const env = { ...process.env, CI: 'true', npm_config_confirm_modules_purge: 'false', RAYON_NUM_THREADS: '2', GOMAXPROCS: '2', GOMEMLIMIT: '256MiB', NODE_OPTIONS: '--max-old-space-size=2048' };
const run = (args, cwd = root, extra = {}) => {
  if (lowDisk() && args[0]?.endsWith('pnpm.cjs') && args.includes('install')) args = [args[0], storeArgument(), ...args.slice(1)];
  const p = spawnSync(process.execPath, args, { cwd, env: { ...env, ...extra }, stdio: 'inherit' });
  if (p.error) throw p.error;
  if (p.status !== 0) throw new Error('Build failed: ' + args.join(' '));
};
const npm = process.env.npm_execpath || resolve('node_modules/npm/bin/npm-cli.js');
const pnpm = resolve('node_modules/pnpm/bin/pnpm.cjs');
const install = !process.argv.includes('--installed');
const npmRun = (args, cwd) => {
  if (!existsSync(npm)) throw new Error('Run this command using npm run upstream:build');
  run([npm, ...args], cwd);
};
mkdirSync('output/build-state', { recursive: true });
for (const name of ['office', 'pdf', 'api']) {
  const cwd = resolve('output/upstream-' + name);
  const files = ['upstream.lock.json', 'package-lock.json', 'scripts/build-upstream.mjs', 'scripts/prepare-' + name + '.mjs', 'integrations/' + name + '.ts', 'src/store.ts'];
  if (name === 'office') files.push('integrations/assistant-sheet-contract.ts');
  if (name !== 'api') files.push('scripts/finalize-' + name + '.mjs');
  if (name === 'pdf') files.push('scripts/download-pdf-fonts.mjs', 'scripts/prepare-ocr.mjs');
  if (name === 'api') files.push('scripts/generate-api-protocol.mjs');
  const fingerprint = createHash('sha256').update(files.map(f => readFileSync(f)).join('\n')).digest('hex');
  const state = 'output/build-state/' + name + '.json';
  const entry = 'public/' + name + '/' + ({ office: 'dasb-office.html', pdf: 'edit-pdf-text.html', api: 'index.html' })[name];
  if (!process.argv.includes('--force') && existsSync(state) && existsSync(entry) && JSON.parse(readFileSync(state)).fingerprint === fingerprint) {
    console.log(name + ': using verified build cache'); continue;
  }
  run(['scripts/download-upstream.mjs', '--only=' + name]);
  run(['scripts/prepare-' + name + '.mjs']);
  if (name === 'office') {
    if (install) run([pnpm, '--dir', cwd, 'install', '--ignore-scripts', '--config.manage-package-manager-versions=false', '--config.confirmModulesPurge=false']);
    run([pnpm, '--dir', cwd, '--recursive', '--filter', '@ranuts/*', 'build']);
    run([pnpm, '--dir', cwd, 'exec', 'vite', 'build', '--config', 'dasb.config.mjs']);
    run(['scripts/finalize-office.mjs']);
  } else if (name === 'pdf') {
    if (install) {
      npmRun(['ci', '--ignore-scripts'], cwd);
      npmRun(['install', '--save-exact', '--ignore-scripts', '@bentopdf/pymupdf-wasm@0.11.16', '@bentopdf/gs-wasm@0.1.1', 'coherentpdf@2.5.5'], cwd);
    }
    run(['scripts/generate-static-tool-links.mjs'], cwd);
    run(['node_modules/vite/bin/vite.js', 'build', '--config', 'dasb.config.mjs'], cwd, { BASE_URL: '/pdf/', SIMPLE_MODE: 'true' });
    run(['scripts/download-pdf-fonts.mjs']);
    run(['scripts/finalize-pdf.mjs']);
    run(['scripts/prepare-ocr.mjs']);
  } else {
    if (install) run([pnpm, '--dir', cwd, '--filter', '@hoppscotch/selfhost-web...', 'install', '--ignore-scripts', '--config.manage-package-manager-versions=false', '--config.engine-strict=false', '--network-concurrency=4', '--child-concurrency=1']);
    run(['scripts/generate-api-protocol.mjs']);
    run([pnpm, '--dir', cwd, '--filter', '@hoppscotch/data', '--filter', '@hoppscotch/kernel', 'run', 'build:code']);
    run([pnpm, '--dir', cwd, '--filter', '@hoppscotch/codemirror-lang-graphql', 'run', 'prepare']);
    run([pnpm, '--dir', cwd, '--filter', '@hoppscotch/js-sandbox', 'exec', 'vite', 'build']);
    run([resolve('output/upstream-pdf/node_modules/vite/bin/vite.js'), 'build', '--config', 'dasb.config.ts'], cwd + '/packages/hoppscotch-selfhost-web');
  }
  if (!existsSync(entry)) throw new Error('Missing native editor build: ' + entry);
  writeFileSync(state, JSON.stringify({ fingerprint, builtAt: new Date().toISOString() }));
  const keep = name === 'pdf' ? ['node_modules'] : name === 'api' ? ['packages/hoppscotch-common/locales/en.json', 'packages/hoppscotch-common/locales/cn.json'] : [];
  compactSource(cwd, keep);
  if (lowDisk() && name === 'pdf') for (const path of ['output/pdf-fonts', 'output/ocr-data']) removeGenerated(path);
  if (name === 'api') compactSource(resolve('output/upstream-pdf'));
}
