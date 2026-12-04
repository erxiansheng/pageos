import { prepareAssistantModel } from './assistant-model.mjs';
import { mkdir, rename, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const shared = ['README.md', 'config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json'];
const models = [
  ['whisper-tiny', 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7', [
    ...shared, 'preprocessor_config.json', 'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
  ]],
  ['Qwen2.5-0.5B-Instruct', '22942cb7d7ba4cc81bb4673549ca4d4614469b5e', [...shared, 'onnx/model_q4.onnx']],
];
const root = resolve('.dasbos-cache/models/onnx-community');

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', ['--fail', '--location', '--retry', '3', '--silent', '--show-error', '--max-time', '300', '-o', dest, url], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error(`下载模型资源失败：${url}`)));
  });
}

for (const [model, revision, files] of models) {
  await Promise.all(files.map(async file => {
    const dest = resolve(root, model, file);
    if ((await stat(dest).catch(() => null))?.size) return;
    await mkdir(dirname(dest), { recursive: true });
    await download(`https://huggingface.co/onnx-community/${model}/resolve/${revision}/${file}`, dest + '.partial');
    await rename(dest + '.partial', dest);
  }));
}

const ocrRoot = resolve('.dasbos-cache/ocr');
const tessdataCommit = '87416418657359cb625c412a48b6e1d6d41c29bd';
const tessdata = `https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${tessdataCommit}/`;
const ocrLanguages = ['cat', 'chi_sim', 'dan', 'nld', 'eng', 'fin', 'fra', 'deu', 'ell', 'ita', 'pol', 'por', 'ron', 'spa', 'rus', 'ukr', 'swe', 'osd'];
await mkdir(ocrRoot, { recursive: true });
await Promise.all([...ocrLanguages.map(lang => lang + '.traineddata'), 'LICENSE'].map(async file => {
  const dest = resolve(ocrRoot, file);
  if ((await stat(dest).catch(() => null))?.size) return;
  await download(tessdata + file, dest + '.partial');
  await rename(dest + '.partial', dest);
}));

await prepareAssistantModel();
