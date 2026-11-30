/* Prefetch code only: never instantiate an editor or touch document storage. */
(() => {
  const connection=navigator.connection;
  if(connection?.saveData||/^(slow-2g|2g)$/.test(connection?.effectiveType||''))return;
  let manifest,used=0;
  const done=new Set();
  async function warm(kind){
    if(document.hidden)return;
    try{
      manifest ||= await fetch('/editor-warmup.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null);
      if(!manifest)return;
      const cache=await caches.open(manifest.cacheName);
      for(const file of manifest.tools[kind]||[]){
        if(done.has(file.url)||used+file.size>4*1024*1024)continue;
        done.add(file.url);used+=file.size;
        if(await cache.match(file.url))continue;
        const response=await fetch(file.url,{cache:'force-cache',priority:'low'});
        if(response.ok)await cache.put(file.url,response);
      }
    }catch{/* Prefetch failure must never interrupt the user's current work. */}
  }
  let timer;
  document.addEventListener('pointerover',event=>{
    const link=event.target.closest?.('a[href^="/tools/"],a[href^="/community/"]');if(!link)return;
    clearTimeout(timer);timer=setTimeout(()=>void warm(link.getAttribute('href').split('/')[2]),180);
  });
  document.addEventListener('pointerout',()=>clearTimeout(timer));
  document.addEventListener('focusin',event=>{
    const link=event.target.closest?.('a[href^="/tools/"],a[href^="/community/"]');if(link)void warm(link.getAttribute('href').split('/')[2]);
  });
  const idle=()=>{void warm('word');};
  if('requestIdleCallback' in window)requestIdleCallback(idle,{timeout:4000});else setTimeout(idle,2500);
})();
