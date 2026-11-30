import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

export const lowDisk = () => process.env.DASB_LOW_DISK_BUILD === '1';
export const storeArgument = () => `--store-dir=${resolve('output/pnpm-store')}`;

export function removeGenerated(path) {
  const root = realpathSync(process.cwd());
  const target = resolve(path);
  const allowed = ['output', 'integrations/community/node_modules'].some(base => {
    const part = relative(resolve(base), target);
    return (part === '' && base !== 'output') || (part !== '' && !part.startsWith('..') && !isAbsolute(part));
  });
  if (!target.startsWith(root + (process.platform === 'win32' ? '\\' : '/')) || !allowed)
    throw new Error(`Refusing to remove non-generated path: ${target}`);
  rmSync(target, { recursive: true, force: true });
}

export function clearPackageCaches() {
  if (!lowDisk()) return;
  for (const path of ['output/npm-cache', 'output/pnpm-store']) removeGenerated(path);
}

// Only ephemeral CI checkouts are compacted. Keep licenses and later locale inputs.
export function compactSource(directory, keep = []) {
  if (!lowDisk()) return;
  const source = resolve(directory);
  if (!source.startsWith(resolve('output/upstream-')) && !source.startsWith(resolve('output/community-source') + (process.platform === 'win32' ? '\\' : '/')))
    throw new Error('Only generated upstream checkouts may be compacted');
  const licenses = readdirSync(source).filter(name => /^(licen[sc]e|copying|notice)([.\-_]|$)/i.test(name));
  const temporary = mkdtempSync(resolve('output/retained-'));
  const retained = [...new Set([...licenses, ...keep])].filter(path => existsSync(join(source, path)));
  for (const path of retained) {
    if (isAbsolute(path) || relative(source, resolve(source, path)).startsWith('..') || resolve(source, path) === source) throw new Error('Unsafe retained path');
    mkdirSync(dirname(join(temporary, path)), { recursive: true });
    renameSync(join(source, path), join(temporary, path));
  }
  removeGenerated(source);
  mkdirSync(source, { recursive: true });
  for (const path of retained) {
    mkdirSync(dirname(join(source, path)), { recursive: true });
    renameSync(join(temporary, path), join(source, path));
  }
  removeGenerated(temporary);
  clearPackageCaches();
  console.log(`[pages] Released build-only source and dependencies: ${directory}`);
}
