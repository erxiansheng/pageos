import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, statfsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copySources, diskBuildRuntime, diskDirectory, isMemoryFilesystem } from '../vendor/dasb-tools/scripts/pages-build.mjs';

const root = realpathSync(process.cwd());
const scratch = process.env.DASBOS_BUILD_TMPDIR;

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
  run(executable, ['scripts/assemble-dasbos.mjs', ...(consumeTools ? ['--consume-tools'] : [])], cwd, env);
}

export function stageBuild(workspace, destination, forEdgeOne) {
  const source = join(workspace, 'dist');
  for (const file of ['index.html', 'native-sw.js', 'native-assets.json']) {
    if (!existsSync(join(source, file))) throw new Error(`Incomplete DasbOS build: ${file}`);
  }

  const stagingRoot = forEdgeOne ? join(destination, '.edgeone') : destination;
  const dist = join(destination, 'dist');
  if (forEdgeOne) {
    // Earlier builds used aliases to the scratch disk. EdgeOne packages the
    // real .edgeone tree, so remove links left by those builds before staging.
    for (const path of [stagingRoot, dist]) {
      if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(path);
    }
    mkdirSync(stagingRoot, { recursive: true });
  }

  const assets = forEdgeOne ? join(stagingRoot, 'assets') : dist;
  // The static builder uses the existing .edgeone/assets tree, so only the
  // final payload crosses from disk to the runner checkout, once.
  rmSync(assets, { recursive: true, force: true });
  if (forEdgeOne) {
    const { bavail, bsize } = statfsSync(stagingRoot);
    console.log(`[pages] Staging EdgeOne assets with ${(bavail * bsize / 1024 ** 3).toFixed(2)} GiB available`);
  }
  const staging = mkdtempSync(join(stagingRoot, '.dasbos-assets-'));
  try {
    const payload = join(staging, 'payload');
    cpSync(source, payload, {
      recursive: true,
      filter(path) {
        if (lstatSync(path).isSymbolicLink()) throw new Error(`Unsupported link in DasbOS build output: ${path}`);
        return true;
      },
    });
    renameSync(payload, assets);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  console.log(`[pages] Build assets ready: ${assets}`);
}

function main() {
  const onMemory = process.platform === 'linux' && isMemoryFilesystem(statfsSync(root).type);
  if (!onMemory && !scratch) {
    const dist = join(root, 'dist');
    if (lstatSync(dist, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(dist);
    build(root, process.execPath, process.env);
    return;
  }
  const disk = diskDirectory(root, [scratch, '/tmp', '/var/tmp', tmpdir()], statfsSync, 6 * 1024 ** 3);
  const workspace = mkdtempSync(join(disk, 'dasbos-build-'));
  const tmp = join(workspace, 'tmp');
  mkdirSync(tmp);
  try {
    run('git', ['init', '-q'], workspace, process.env);
    copySources(root, workspace, { copyGit: false });
    const { executable, env } = diskBuildRuntime(workspace, {
      ...process.env, CI: 'true', TMPDIR: tmp, DASB_LOW_DISK_BUILD: '1',
      npm_config_cache: join(workspace, 'vendor', 'dasb-tools', 'output', 'npm-cache'),
    });
    console.log('[pages] Building DasbOS on disk. Node version:');
    run(executable, ['--version'], workspace, env);
    run(executable, [env.npm_execpath, 'ci', '--no-audit', '--no-fund'], workspace, env);
    build(workspace, executable, env, true);
    stageBuild(workspace, root, onMemory);
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
