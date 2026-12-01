import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statfsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { copySources, diskBuildRuntime, diskDirectory, isMemoryFilesystem } from '../vendor/dasb-tools/scripts/pages-build.mjs';

const root = realpathSync(process.cwd());
const scratch = process.env.PAGEOS_BUILD_TMPDIR;

function run(command, args, cwd, env) {
  const child = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (child.error) throw child.error;
  if (child.status !== 0) throw new Error(`${command} exited with code ${child.status ?? child.signal}`);
}

function build(cwd, executable, env, consumeTools = false) {
  const npm = env.npm_execpath;
  if (!npm) throw new Error('Run the build with npm run build.');
  run(executable, [npm, 'run', 'build:app'], cwd, env);
  run(executable, [npm, 'run', 'build:tools'], cwd, env);
  if (consumeTools) {
    const tools = join(cwd, 'vendor', 'dasb-tools');
    for (const name of ['node_modules', 'output', 'public']) rmSync(join(tools, name), { recursive: true, force: true });
  }
  run(executable, [npm, 'run', 'build:models'], cwd, env);
  run(executable, ['scripts/assemble-pageos.mjs', ...(consumeTools ? ['--consume-tools'] : [])], cwd, env);
}

function stageEdgeOne(workspace) {
  // EdgeOne's static builder skips its own copy when .edgeone/assets already
  // exists after the configured build command. Keep assets a real directory
  // inside the staging root so the platform can enumerate the entire output.
  const staging = join(workspace, 'edgeone-output');
  const assets = join(staging, 'assets');
  const edgeone = join(root, '.edgeone');
  const dist = join(root, 'dist');
  mkdirSync(staging);
  for (const file of ['index.html', 'native-sw.js', 'native-assets.json']) {
    if (!existsSync(join(workspace, 'dist', file))) throw new Error(`Incomplete PageOS build: ${file}`);
  }

  let hadStaging = false;
  try {
    const entry = lstatSync(edgeone);
    if (!entry.isDirectory() && !entry.isSymbolicLink()) throw new Error(`Expected a staging directory at ${edgeone}`);
    hadStaging = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (hadStaging && existsSync(edgeone)) {
    const existing = realpathSync(edgeone);
    cpSync(existing, staging, {
      recursive: true, verbatimSymlinks: true,
      filter: source => source !== join(existing, 'assets'),
    });
  }
  renameSync(join(workspace, 'dist'), assets);
  if (hadStaging) {
    // Rename alongside the current target so swapping a tmpfs directory does
    // not copy any stale deployment payload back into memory or onto disk.
    const backup = mkdtempSync(join(root, '.pageos-edgeone-'));
    const saved = join(backup, 'output');
    renameSync(edgeone, saved);
    try { symlinkSync(staging, edgeone, 'dir'); }
    catch (error) {
      renameSync(saved, edgeone);
      rmSync(backup, { recursive: true, force: true });
      throw error;
    }
    rmSync(backup, { recursive: true, force: true });
  } else {
    symlinkSync(staging, edgeone, 'dir');
  }
  rmSync(dist, { recursive: true, force: true });
  symlinkSync(assets, dist, 'dir');
  console.log(`[pages] Disk-backed EdgeOne assets ready: ${assets}`);
}

function main() {
  const onMemory = process.platform === 'linux' && isMemoryFilesystem(statfsSync(root).type);
  if (!onMemory && !scratch) {
    if (existsSync(join(root, 'dist')) && lstatSync(join(root, 'dist')).isSymbolicLink()) {
      rmSync(join(root, 'dist'));
    }
    build(root, process.execPath, process.env);
    return;
  }
  const disk = diskDirectory(root, [scratch, '/tmp', '/var/tmp', tmpdir()], statfsSync, 6 * 1024 ** 3);
  const workspace = mkdtempSync(join(disk, 'pageos-build-'));
  const tmp = join(workspace, 'tmp');
  mkdirSync(tmp);
  try {
    run('git', ['init', '-q'], workspace, process.env);
    copySources(root, workspace, { copyGit: false });
    const { executable, env } = diskBuildRuntime(workspace, {
      ...process.env, CI: 'true', TMPDIR: tmp, DASB_LOW_DISK_BUILD: '1',
      npm_config_cache: join(workspace, 'vendor', 'dasb-tools', 'output', 'npm-cache'),
    });
    console.log('[pages] Building PageOS on disk. Node version:');
    run(executable, ['--version'], workspace, env);
    run(executable, [env.npm_execpath, 'ci', '--no-audit', '--no-fund'], workspace, env);
    build(workspace, executable, env, true);
    stageEdgeOne(workspace);
  } finally {
    // Only the packaged assets need to survive until the platform uploads them.
    for (const name of ['node_modules', 'vendor', 'output', '.pageos-cache', 'tmp']) {
      rmSync(join(workspace, name), { recursive: true, force: true });
    }
  }
}

main();
