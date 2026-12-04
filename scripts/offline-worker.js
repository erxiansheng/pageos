/* The deployment adds a versioned allowlist. API results and user records are never cached here. */
const { cacheName, precache, assets, native } = config;
const known = new Map(assets);
const staticURL = path => path === '/' || path.endsWith('/') ? path + 'index.html' : path;

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(precache);
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if ((key.startsWith('dasbos-static-') || key.startsWith('pageos-static-')) && key !== cacheName) await caches.delete(key);
  }
  await self.clients.claim();
})()));

async function cacheFile(path) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(path);
  if (cached) return cached;
  const response = await fetch(path);
  if (response.ok && response.status !== 206) {
    try { await cache.put(path, response.clone()); } catch { /* A full cache does not stop the application. */ }
  }
  return response;
}

async function* readParts(entry) {
  for (const part of entry.parts) {
    const response = await cacheFile(part.url);
    if (!response.ok || !response.body) throw new Error('Native asset is unavailable');
    const body = part.encoding === 'gzip' ? response.body.pipeThrough(new DecompressionStream('gzip')) : response.body;
    const reader = body.getReader();
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        yield value;
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (length !== (part.decodedSize ?? part.size)) throw new Error('Incomplete native asset');
  }
}

function streamParts(entry) {
  const chunks = readParts(entry);
  return new Response(new ReadableStream({
    async pull(controller) {
      const { done, value } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: () => chunks.return(),
  }), { headers: {
    'Content-Type': entry.type,
    'Content-Length': String(entry.size),
    'Cross-Origin-Resource-Policy': 'same-origin',
  } });
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET' || event.request.headers.has('range')) return;
  let path;
  try { path = url.pathname.split('/').map(part => encodeURIComponent(decodeURIComponent(part))).join('/'); }
  catch { return; }
  if (native[path]) {
    event.respondWith(streamParts(native[path]));
    return;
  }
  // Assistant weights persist in their own versioned cache after explicit opt-in.
  if (path.startsWith('/assistant-model/')) return;
  path = staticURL(path);
  if (known.has(path)) event.respondWith(cacheFile(path));
  else if (path.startsWith('/community/models/')) event.respondWith(new Response(null, { status: 404 }));
});

self.addEventListener('message', event => {
  const { type, prefixes, route } = event.data ?? {};
  const port = event.ports[0];
  if (type !== 'dasbos:cache-tool' || !port || !Array.isArray(prefixes) ||
    !prefixes.length || prefixes.some(path => typeof path !== 'string' || path === '/')) return;
  event.waitUntil((async () => {
    const selected = path => {
      if ((path.startsWith('/community/assets/onnx/') || path.startsWith('/community/lab/assets/ort-wasm-')) && route !== '/community/speech/') return false;
      if (path.startsWith('/community/assets/ffmpeg/') && route !== '/community/converter/') return false;
      if (path.startsWith('/community/assets/excalidraw/') && route !== '/community/excalidraw/') return false;
      return prefixes.some(prefix => path === prefix || prefix.endsWith('/') && path.startsWith(prefix));
    };
    const paths = new Set(assets.filter(([path]) => selected(path)).map(([path]) => path));
    for (const [path, entry] of Object.entries(native)) {
      if (selected(path)) for (const part of entry.parts) paths.add(part.url);
    }
    const total = [...paths].reduce((sum, path) => sum + (known.get(path) ?? 0), 0);
    let loaded = 0;
    const queue = [...paths];
    try {
      if (!queue.length) throw new Error('No cacheable resources');
      await Promise.all(Array.from({ length: 6 }, async () => {
        for (let path = queue.pop(); path; path = queue.pop()) {
          const response = await cacheFile(path);
          if (!response.ok) throw new Error('Unable to download resource');
          // Cache.put resolves only once the cached copy has been persisted.
          if (!await (await caches.open(cacheName)).match(path)) throw new Error('Browser storage is full');
          void response.body?.cancel().catch(() => {});
          loaded += known.get(path) ?? 0;
          port.postMessage({ loaded, total });
        }
      }));
      port.postMessage({ done: true });
    } catch {
      port.postMessage({ error: '无法完成缓存，请检查网络和浏览器存储空间。' });
    }
  })());
});
