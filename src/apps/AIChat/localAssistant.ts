import type { ChatMessage } from '@/api/ai.api';
import wasmUrl from '@wllama/wllama/esm/wasm/wllama.wasm?url';

const directory = '/assistant-model/';
const manifestURL = directory + 'manifest.json';
// Reuse previously downloaded model shards.
const cacheName = 'pageos-minicpm5-1b-q4-v1';
const modelSize = 688_065_920;
const partSize = 10 * 1024 ** 2;

interface ModelPart { name: string; size: number; sha256: string }
interface Manifest { model: string; revision: string; size: number; parts: ModelPart[] }
type Progress = (loaded: number, total: number, initializing: boolean) => void;

function validManifest(manifest: Manifest) {
  return manifest.model === 'MiniCPM5-1B-Q4_K_M' && manifest.revision === '5385560dd3e232bcc3577fd9442c332cad2facbd' &&
    manifest.size === modelSize && Array.isArray(manifest.parts) && manifest.parts.length === Math.ceil(modelSize / partSize) &&
    manifest.parts.every((part, index) =>
      /^\d{3}-[a-f0-9]{16}\.bin$/.test(part.name) &&
      part.name === `${String(index).padStart(3, '0')}-${part.sha256.slice(0, 16)}.bin` &&
      part.size === Math.min(partSize, modelSize - index * partSize) && /^[a-f0-9]{64}$/.test(part.sha256));
}

async function readModel(progress: Progress, signal: AbortSignal) {
  const cache = await caches.open(cacheName);
  const existing = await cache.match(manifestURL);
  const source = existing ?? await fetch(manifestURL, { signal });
  if (!source.ok) throw new Error('找不到模型清单，请检查部署版本。');
  const manifest: Manifest = await source.clone().json();
  if (!validManifest(manifest)) throw new Error('模型清单无效。');
  if (!existing) await cache.put(manifestURL, source);
  else void source.body?.cancel();

  let loaded = 0;
  const chunks = new Array<Blob>(manifest.parts.length);
  const pending = manifest.parts.entries();
  progress(0, modelSize, false);

  const transfer = new AbortController();
  const abort = () => transfer.abort(signal.reason);
  signal.addEventListener('abort', abort, { once: true });
  if (signal.aborted) abort();
  const download = async () => {
    for (const [index, part] of pending) {
      transfer.signal.throwIfAborted();
      const url = directory + part.name;
      const stored = await cache.match(url);
      const cached = await stored?.blob();
      if (cached?.size === part.size) {
        chunks[index] = cached;
      } else {
        const response = await fetch(url, { cache: 'no-store', signal: transfer.signal });
        if (!response.ok) throw new Error(`无法下载模型分片 ${index + 1}。`);
        const blob = await response.blob();
        const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
        const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        if (blob.size !== part.size || actual !== part.sha256) throw new Error(`模型分片 ${index + 1} 校验失败。`);
        await cache.put(url, new Response(blob));
        chunks[index] = blob;
      }
      loaded += part.size;
      progress(loaded, modelSize, false);
    }
  };
  try {
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => download().catch(error => {
      if (!transfer.signal.aborted) transfer.abort(error);
      throw error;
    })));
    transfer.signal.throwIfAborted();
    const failure = results.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
  } finally {
    signal.removeEventListener('abort', abort);
  }
  progress(modelSize, modelSize, true);
  return new Blob(chunks);
}

type Backend = 'GPU' | 'CPU';
type Adapter = { info?: { isFallbackAdapter?: boolean } };

export async function startLocalAssistant(progress: Progress, signal: AbortSignal, forceCPU = false) {
  const { Wllama, LoggerWithoutDebug } = await import('@wllama/wllama');
  if (!('Suspending' in WebAssembly) || !('promising' in WebAssembly)) {
    throw new Error('此浏览器缺少本机模型所需的 WebAssembly JSPI。请升级浏览器或使用第三方 API。');
  }
  const model = await readModel(progress, signal);
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(options: { powerPreference: string }): Promise<Adapter | null> } }).gpu;
  const adapter = !forceCPU && await gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  async function load(backend: Backend) {
    signal.throwIfAborted();
    let offloaded = false;
    const report = (message: unknown) => {
      if (typeof message === 'string' && /offloaded [1-9]\d*\/\d+ layers to GPU/i.test(message)) offloaded = true;
    };
    const engine = new Wllama({ default: new URL(wasmUrl, location.href).href }, {
      suppressNativeLog: backend === 'CPU',
      logger: backend === 'GPU' ? { ...LoggerWithoutDebug, debug: report, log: report } : LoggerWithoutDebug,
    });
    try {
      await engine.loadModel([model], {
        n_ctx: 4096, n_threads: crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 2, 4) : 1,
        n_gpu_layers: backend === 'GPU' ? 999 : 0,
      });
      signal.throwIfAborted();
      if (backend === 'GPU' && !offloaded) throw new Error('模型未能加载到 GPU');
      return { engine, backend };
    } catch (error) {
      await engine.exit().catch(() => {});
      throw error;
    }
  }
  if (adapter && !adapter.info?.isFallbackAdapter) {
    try { return await load('GPU'); }
    catch { signal.throwIfAborted(); }
  }
  return load('CPU');
}

export type LocalAssistant = Awaited<ReturnType<typeof startLocalAssistant>>;

const codeSchema = { type: 'object', properties: { code: { type: 'string' } }, required: ['code'], additionalProperties: false };

export async function* localChat(session: LocalAssistant, messages: ChatMessage[], signal: AbortSignal, format?: 'code' | object) {
  const stream = await session.engine.createChatCompletion({
    stream: true, messages, max_tokens: 768, temperature: format ? 0 : 0.25, abortSignal: signal,
    ...(format ? { response_format: {
      type: 'json_schema' as const, json_schema: {
        name: format === 'code' ? 'program' : 'application_plan', schema: format === 'code' ? codeSchema : format,
      },
    } } : {}),
    chat_template_kwargs: { enable_thinking: false, thinking: false },
  });
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content;
    if (content) yield content;
  }
}
