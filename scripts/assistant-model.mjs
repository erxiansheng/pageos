import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const filename = 'MiniCPM5-1B-Q4_K_M.gguf';
const root = resolve('.dasbos-cache/assistant');
const file = resolve(root, filename);
const revision = '5385560dd3e232bcc3577fd9442c332cad2facbd';
const hash = '81b64d05a23b17b34c475f42b3e72fbde62d4b92cc34541f7a8031d0752deafa';
const upstream = `https://huggingface.co/openbmb/MiniCPM5-1B-GGUF/resolve/${revision}/${filename}`;
const partSize = 10 * 1024 ** 2;

async function checksum(path) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}

export async function prepareAssistantModel() {
  if (existsSync(file) && await checksum(file) === hash) return;
  await mkdir(root, { recursive: true });
  const partial = file + '.' + process.pid + '.partial';
  try {
    const result = spawnSync('curl', ['--fail', '--location', '--retry', '3', '--silent',
      '--show-error', '--max-time', '600', upstream + '?download=true', '-o', partial], { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('Unable to download the pinned MiniCPM5-1B model', { cause: result.error });
    if (await checksum(partial) !== hash) throw new Error('MiniCPM5-1B model checksum mismatch');
    await rename(partial, file);
  } finally {
    await rm(partial, { force: true });
  }
}

export async function bundleAssistantModel(output) {
  const directory = resolve(output, 'assistant-model');
  await mkdir(directory, { recursive: true });
  const manifest = { model: 'MiniCPM5-1B-Q4_K_M', revision, size: 0, parts: [] };
  for await (const chunk of createReadStream(file, { highWaterMark: partSize })) {
    const sha256 = createHash('sha256').update(chunk).digest('hex');
    const name = `${String(manifest.parts.length).padStart(3, '0')}-${sha256.slice(0, 16)}.bin`;
    await writeFile(resolve(directory, name), chunk);
    manifest.parts.push({ name, size: chunk.length, sha256 });
    manifest.size += chunk.length;
  }
  await writeFile(resolve(directory, 'manifest.json'), JSON.stringify(manifest));
}
