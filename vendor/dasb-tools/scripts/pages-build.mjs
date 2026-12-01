import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync,
  renameSync, rmSync, statfsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const isMemoryFilesystem = type => [0x01021994, 0x858458f6].includes(Number(type) >>> 0);

export function inside(parent, child) {
  const part = relative(resolve(parent), resolve(child));
  return part !== '' && part !== '..' && !part.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(part);
}

export function diskDirectory(root, candidates, inspect = statfsSync, minimumBytes = 4 * 1024 ** 3) {
  const failures = [];
  for (const candidate of [...new Set(candidates.filter(Boolean))]) {
    try {
      const path = realpathSync(candidate);
      if (path === root || inside(root, path)) throw new Error('inside source workspace');
      const info = inspect(path);
      if (isMemoryFilesystem(info.type)) throw new Error('RAM filesystem');
      const available = Number(info.bavail) * Number(info.bsize);
      if (available < minimumBytes) throw new Error(`only ${(available / 1024 ** 3).toFixed(1)} GiB free`);
      console.log(`[pages] Disk workspace: ${path}, ${(available / 1024 ** 3).toFixed(1)} GiB available`);
      return path;
    } catch (error) { failures.push(`${candidate}: ${error.message}`); }
  }
  throw new Error(`No disk build directory with at least ${minimumBytes / 1024 ** 3} GiB free. Set DASB_BUILD_TMPDIR to a disk-backed directory. ${failures.join('; ')}`);
}

function execute(command, args, cwd, env) {
  const result = spawnSync(command, args, { cwd, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} exited with code ${result.status}`);
}

export function copySources(root, destination, { copyGit = true } = {}) {
  const checkout = existsSync(join(root, '.git'));
  if (copyGit && !checkout) throw new Error('Disk build requires a Git checkout');
  // Some hosts deliver a source archive. Use the scratch checkout as an empty
  // index and still honor the source tree's ignore rules in that case.
  const repository = checkout ? [] : [`--git-dir=${join(destination, '.git')}`, `--work-tree=${root}`];
  const listing = spawnSync('git', [...repository, 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 ** 2,
  });
  if (listing.status !== 0) throw new Error(`Cannot list source files: ${listing.stderr}`);
  for (const file of new Set(listing.stdout.split('\0').filter(Boolean))) {
    const source = resolve(root, file);
    const target = resolve(destination, file);
    if (!inside(root, source) || !inside(destination, target)) throw new Error(`Unsafe source path: ${file}`);
    if (!existsSync(source)) continue; // A locally deleted tracked file stays deleted.
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target, { recursive: true, verbatimSymlinks: true });
  }
  // Source distribution and pinned upstream patches use Git metadata.
  if (copyGit) cpSync(join(root, '.git'), join(destination, '.git'), { recursive: true, verbatimSymlinks: true });
}

export function moveDependencies(root, destination) {
  const source = join(root, 'node_modules');
  const target = join(destination, 'node_modules');
  if (!existsSync(source)) throw new Error('Run npm ci before npm run build');
  try { renameSync(source, target); }
  catch (error) {
    if (error.code !== 'EXDEV') throw error;
    cpSync(source, target, { recursive: true, verbatimSymlinks: true });
    // Both paths are fixed generated directories, never arbitrary caller input.
    if (!inside(root, source) || !inside(destination, target) || !existsSync(join(target, 'vite/package.json')))
      throw new Error('Refusing to remove an unverified dependency directory');
    rmSync(source, { recursive: true, force: true });
  }
  symlinkSync(target, source, process.platform === 'win32' ? 'junction' : 'dir');
}

export function publishDist(root, workspace, { link = false } = {}) {
  const source = join(workspace, 'dist');
  const destination = join(root, 'dist');
  for (const entry of ['index.html', 'deployment-report.json']) {
    if (!existsSync(join(source, entry))) throw new Error(`Build output missing ${entry}; original dist retained`);
  }
  if (!inside(workspace, source) || !inside(root, destination) || root === workspace)
    throw new Error('Unsafe build output path');
  rmSync(destination, { recursive: true, force: true });
  if (link) symlinkSync(source, destination, process.platform === 'win32' ? 'junction' : 'dir');
  else cpSync(source, destination, { recursive: true, verbatimSymlinks: true });
  console.log(`[pages] ${link ? 'Linked disk build' : 'Published finished build'} to ${destination}`);
}

export function nodeArchive(manifest, arch) {
  if (!['x64', 'arm64'].includes(arch)) throw new Error(`Unsupported Linux architecture: ${arch}`);
  const match = manifest.match(new RegExp(`^([a-f0-9]{64})\\s+(node-v24\\.[0-9]+\\.[0-9]+-linux-${arch}\\.tar\\.gz)$`, 'm'));
  if (!match) throw new Error('Official Node 24 checksum manifest is invalid');
  return { checksum: match[1], filename: match[2] };
}

export function diskBuildRuntime(workspace, env) {
  if (Number(process.versions.node.split('.')[0]) >= 24) return { executable: process.execPath, env };
  const directory = join(workspace, 'output/pages-node24');
  mkdirSync(directory, { recursive: true });
  const base = 'https://nodejs.org/dist/latest-v24.x/';
  const manifest = join(directory, 'SHASUMS256.txt');
  execute('curl', ['--fail', '--location', '--retry', '3', '--max-time', '180', base + 'SHASUMS256.txt', '-o', manifest], workspace, env);
  const { checksum, filename } = nodeArchive(readFileSync(manifest, 'utf8'), process.arch);
  const archive = join(directory, filename);
  execute('curl', ['--fail', '--location', '--retry', '3', '--max-time', '300', base + filename, '-o', archive], workspace, env);
  if (createHash('sha256').update(readFileSync(archive)).digest('hex') !== checksum) throw new Error('Node archive SHA-256 mismatch');
  execute('tar', ['-xzf', archive, '--strip-components=1', '-C', directory], workspace, env);
  rmSync(archive);
  const executable = join(directory, 'bin/node');
  return { executable, env: { ...env, PATH: `${directory}/bin:${env.PATH || ''}`, npm_execpath: join(directory, 'lib/node_modules/npm/bin/npm-cli.js') } };
}

export function main() {
  const root = realpathSync(process.cwd());
  const relocate = process.platform === 'linux' && (isMemoryFilesystem(statfsSync(root).type) || Boolean(process.env.DASB_BUILD_TMPDIR));
  if (!relocate) {
    execute(process.execPath, ['scripts/build-project.mjs'], root, process.env);
    return;
  }
  const disk = diskDirectory(root, [process.env.DASB_BUILD_TMPDIR, '/tmp', '/var/tmp', tmpdir()]);
  const workspace = mkdtempSync(join(disk, 'dasb-pages-'));
  console.log(`[pages] Moving heavy build out of ${root} into ${workspace}`);
  copySources(root, workspace);
  moveDependencies(root, workspace);
  const { executable, env } = diskBuildRuntime(workspace, { ...process.env, CI: 'true', DASB_LOW_DISK_BUILD: '1', npm_config_cache: join(workspace, 'output/npm-cache') });
  execute(executable, ['--version'], workspace, env);
  execute(executable, ['scripts/build-project.mjs'], workspace, env);
  publishDist(root, workspace, { link: true });
  // The platform next copies dist into .edgeone/assets. Keep dist on disk so
  // only that packaging copy occupies RAM. Both links must survive post-build.
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main();
