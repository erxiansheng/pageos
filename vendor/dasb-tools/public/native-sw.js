const nativeAssets = /*__NATIVE_ASSETS__*/{};
const deliveryWarmup = /*__EDITOR_WARMUP__*/{ cacheName: 'dasb-editor-code-dev', files: [] };
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async()=>{
  await self.clients.claim();
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('dasb-editor-code-')&&key!==deliveryWarmup.cacheName).map(key=>caches.delete(key)));
})()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  const entry = nativeAssets[url.pathname];
  if (!entry) {
    if(deliveryWarmup.files.includes(url.pathname))event.respondWith((async()=>{
      const cache=await caches.open(deliveryWarmup.cacheName).catch(()=>null);
      const cached=await cache?.match(url.pathname);if(cached)return cached;
      const response=await fetch(event.request);
      if(response.ok&&cache)await cache.put(url.pathname,response.clone()).catch(()=>{});
      return response;
    })());
    return;
  }
  event.respondWith(Promise.resolve(new Response(new ReadableStream({
    async start(controller) {
      try {
        for (const part of entry.parts) {
          const response = await fetch(part.url);
          if (!response.ok || !response.body)
            throw new Error('Native resource part unavailable');
          const reader = response.body.getReader();
          let received = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.byteLength;
            controller.enqueue(value);
          }
          if (received !== part.size) throw new Error('Native resource part truncated');
        }
        controller.close();
      } catch (error) { controller.error(error); }
    },
  }), { headers: { 'Content-Type': entry.type, 'Content-Length': String(entry.size), 'Cross-Origin-Resource-Policy': 'same-origin' } })));
});
