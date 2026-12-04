import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const cwd = resolve('vendor/dasb-tools');
const npm = process.env.npm_execpath;

function run(args) {
  const child = spawnSync(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, CI: 'true' } });
  if (child.error) throw child.error;
  if (child.status !== 0) process.exit(child.status ?? 1);
}

if (!npm) throw new Error('Run the tools build via npm.');
if (!existsSync(resolve(cwd, 'node_modules/vite/package.json'))) run([npm, 'ci', '--no-audit', '--no-fund']);
// This vendored project shares DasbOS's Git checkout. Run the portable build
// pipeline directly, including its upstream locks, patches and licenses.
run(['scripts/build-project.mjs']);
