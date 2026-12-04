import { bundleAssistantModel } from './assistant-model.mjs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const output = resolve('dist');
const tools = resolve('vendor/dasb-tools/dist');
const models = resolve('.pageos-cache/models');
const moveToolAsset = process.argv.includes('--consume-tools') ? renameSync : copyFileSync;
const partition = 20 * 1024 * 1024;
const encode = path => '/' + path.split('/').map(encodeURIComponent).join('/');
const pathFrom = (dir, file) => relative(dir, file).replaceAll('\\', '/');
const native = Object.fromEntries(Object.entries(JSON.parse(readFileSync(resolve(tools, 'native-assets.json'), 'utf8')))
  .map(([path, entry]) => [encode(path.slice(1)), entry]));

function list(directory) {
  return readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const file = resolve(directory, entry.name);
    return entry.isDirectory() ? list(file) : entry.isFile() ? [file] : [];
  });
}

const desktop = list(output).map(file => pathFrom(output, file))
  .filter(file => file === 'index.html' || file === 'design/pageos-desktop.html' || file === 'win-logo.svg' ||
    file.startsWith('assets/') || file.startsWith('wallpapers/') || file.startsWith('code-runtime/') ||
    /^app-icons\/(?:mac\/)?[^/]+\.(svg|png|ico)$/.test(file));

for (const source of list(tools)) {
  const path = pathFrom(tools, source);
  if (['native-sw.js', 'native-assets.json', 'deployment-report.json', '_headers'].includes(path) || path.split('/').includes('.vite')) continue;
  const dest = resolve(output, path === 'index.html' ? 'dasb-tools.html' : path);
  if (existsSync(dest)) throw new Error(`Conflicting PageOS and DASB asset: ${path}`);
  mkdirSync(dirname(dest), { recursive: true });
  moveToolAsset(source, dest);
}

for (const file of list(models)) {
  const path = 'community/models/' + pathFrom(models, file);
  if (path.endsWith('.partial')) throw new Error(`Incomplete model resource: ${path}`);
  if (statSync(file).size <= partition) {
    const dest = resolve(output, path);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(file, dest);
    continue;
  }
  const parts = [];
  const size = statSync(file).size;
  let bytes = 0;
  mkdirSync(resolve(output, '__native-assets'), { recursive: true });
  for await (const chunk of createReadStream(file, { highWaterMark: partition })) {
    const compressed = gzipSync(chunk, { level: 3 });
    const useCompression = compressed.length < chunk.length;
    const payload = useCompression ? compressed : chunk;
    const hash = createHash('sha256').update(payload).digest('hex');
    const name = `__native-assets/${hash}.bin`;
    writeFileSync(resolve(output, name), payload);
    parts.push({ url: '/' + name, size: payload.length,
      ...(useCompression ? { encoding: 'gzip', decodedSize: chunk.length } : {}),
    });
    bytes += chunk.length;
  }
  if (bytes !== size) throw new Error(`Model resource changed during the build: ${path}`);
  native[encode(path)] = { size, type: 'application/octet-stream', parts };
}

// Keep the complete Scribe language selector available in the local application.
const ocr = resolve(output, 'community/ocr');
const ocrWorker = resolve(ocr, 'scribe.js/tess/worker-script/index.js');
const ocrCode = readFileSync(ocrWorker, 'utf8');
if (!/const langPathDownload = [^;]+;/.test(ocrCode)) throw new Error('Scribe OCR loader changed');
writeFileSync(ocrWorker, ocrCode.replace(/const langPathDownload = [^;]+;/,
  'const langPathDownload = self.location.origin + "/community/ocr/tessdata";'));
const ocrHtml = resolve(ocr, 'index.html');
writeFileSync(ocrHtml, readFileSync(ocrHtml, 'utf8').replace(' https://cdn.jsdelivr.net', ''));
for (const file of list(resolve('.pageos-cache/ocr'))) {
  const name = pathFrom(resolve('.pageos-cache/ocr'), file);
  if (name.endsWith('.partial')) throw new Error(`Incomplete OCR resource: ${name}`);
  if (name.endsWith('.traineddata')) writeFileSync(resolve(ocr, 'tessdata', name + '.gz'), gzipSync(readFileSync(file)));
  else copyFileSync(file, resolve(ocr, 'tessdata', name));
}

await bundleAssistantModel(output);

const assets = list(output).filter(file => pathFrom(output, file) !== '_headers').map(file => {
  const path = pathFrom(output, file);
  return [encode(path), statSync(file).size];
});
const key = createHash('sha256')
  .update(JSON.stringify(assets))
  .update(JSON.stringify(native))
  .update(readFileSync('scripts/offline-worker.js'));
for (const file of desktop) key.update(readFileSync(resolve(output, file)));

const config = {
  cacheName: 'pageos-static-' + key.digest('hex').slice(0, 16),
  precache: desktop.map(encode),
  assets,
  native,
};
writeFileSync(resolve(output, 'native-assets.json'), JSON.stringify(native));
writeFileSync(resolve(output, 'native-sw.js'), 'const config = ' + JSON.stringify(config) + ';\n' + readFileSync('scripts/offline-worker.js', 'utf8'));
console.log(`PageOS bundled ${assets.length} same-origin files, ${Math.round(assets.reduce((total, [, bytes]) => total + bytes, 0) / 1024 ** 2)} MiB`);
