/* Same-origin delivery for native resources split for static hosting limits. */
try {
  const requested=new URLSearchParams(location.search).get('lang');
  window.dasbLanguage=requested==='en'?'en':requested?.startsWith('zh')?'zh-CN':localStorage.getItem('dasb.language')||'zh-CN';
  localStorage.setItem('dasb.language',window.dasbLanguage);document.documentElement.lang=window.dasbLanguage;
  if(location.pathname.startsWith('/editors/image/')){const meta=document.createElement('meta');meta.name='pikado-language';meta.content=window.dasbLanguage;document.head.append(meta);}
  if(location.pathname.startsWith('/community/encrypt/'))localStorage.setItem('language',window.dasbLanguage==='en'?'en_US':'zh_CN');
  if(location.pathname.startsWith('/community/ittools/'))localStorage.setItem('locale',window.dasbLanguage==='en'?'en':'zh');
  if(location.pathname.startsWith('/office/')){const url=new URL(location.href);url.searchParams.set('locale',window.dasbLanguage);history.replaceState(null,'',url);}
}catch{window.dasbLanguage='zh-CN';}
if(!document.querySelector('script[src="/ui-locale.js"]')){const language=document.createElement('script');language.src='/ui-locale.js';language.defer=true;document.head.append(language);}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/native-sw.js', { scope: '/', updateViaCache: 'none' })
    .catch(error => console.warn('Native asset delivery unavailable', error));
}
if(location.pathname==='/'||location.pathname==='/files/'){
  const script=document.createElement('script');script.src='/editor-warmup.js';script.defer=true;document.head.append(script);
}

// Keep the tool's home link inside the desktop window.
if (window.parent !== window) document.addEventListener('click', event => {
  const link = event.target instanceof Element && event.target.closest('a[href="/"]');
  if (link) link.href = '/files/';
}, true);
