/* Repaint SVG-Edit's existing localized controls without rebuilding the canvas. */
(() => {
  let attached=false,queue=Promise.resolve();
  async function sync(){
    const editor=window.dasbSvgEditor;if(!editor?.i18next)return;
    const lang=window.dasbLanguage==='en'?'en':'zh-CN';
    const response=await fetch('/locales/svg-'+lang+'.json');if(!response.ok)throw Error('SVG language resource unavailable');
    editor.i18next.addResourceBundle(lang,'translation',await response.json(),true,true);
    await editor.i18next.changeLanguage(lang);editor.configObj.pref('lang',lang);
    for(const element of document.querySelectorAll('*')){
      if(!element.tagName.includes('-')||element.closest('#svgcontent'))continue;
      for(const name of element.constructor.observedAttributes||[]){
        const value=element.getAttribute(name);if(value===null)continue;
        const key=name.replace('-','.');
        if(editor.i18next.exists(key)){const next=editor.i18next.t(key);if(next!==value)element.setAttribute(name,next);}
        else if(name==='title'&&typeof element.attributeChangedCallback==='function')element.attributeChangedCallback(name,'__dasb_locale__',value);
      }
    }
    editor.svgCanvas.runExtensions('langChanged',lang);
  }
  function attach(){if(attached||!window.dasbSvgReady)return;attached=true;window.dasbSvgSync=()=>{queue=queue.catch(()=>{}).then(sync);return queue;};window.addEventListener('dasb:language',()=>void window.dasbSvgSync().catch(console.error));void window.dasbSvgSync().catch(console.error);}
  window.addEventListener('dasb:svg-ready',attach);attach();
})();
