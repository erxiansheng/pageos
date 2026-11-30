/* Interface-only localization. Editable content, values and document data are never translated. */
(() => {
  if (window.DASBLocale) return;
  const locale = window.dasbLanguage || 'zh-CN';
  let language = locale, dictionaries = {}, activeMap = {}, reverseFolded = {}, applying = false, switching = false;
  const originalText = new WeakMap(), originalAttributes = new WeakMap();
  const implicitOptionValues = new WeakMap();
  const listeners = new Set();
  let observer,langObserver;
  const nativeDialog={alert:window.alert.bind(window),confirm:window.confirm.bind(window),prompt:window.prompt.bind(window)};
  window.alert=message=>nativeDialog.alert(translate(String(message)));
  window.confirm=message=>nativeDialog.confirm(translate(String(message)));
  window.prompt=(message,value)=>nativeDialog.prompt(translate(String(message)),value);
  const tool = document.body?.dataset.communityTool || location.pathname.match(/\/(?:community|tools|editors)\/([^/]+)/)?.[1] || (location.pathname.startsWith('/office/')?'office':location.pathname.startsWith('/api/')?'api':location.pathname.startsWith('/pdf/')?'pdf':'');
  const protectedContent = '[data-i18n-skip],textarea,input,[contenteditable],pre,code,.cm-editor,.monaco-editor,.jse-contents,.vditor-content,.ProseMirror,.tc-tiddler-frame,.layername,.layer-name,.track-name,.filename,.file-name,.entry-name,.list-item-name,#piskel-name,.piskel-name,#svgcontent';
  const interfaceSelectors = [
    'button','summary','option','[role="menuitem"]','[role="tab"]','[role="tooltip"]',
    '.home-header','.home-intro','.home-category-tabs','.home-group-heading','.home-card-open','.home-office-actions','.home-source','.home-secondary','.home-results','.home-no-results','.home-footer','.home-backup','.home-empty',
    '.lab-header','.lab-toolbar','.lab-dropzone','.lab-field>span','.lab-panel>h2','.lab-panel>p','.lab-help','.lab-table thead',
    '#dasb-tool-menu','#dasb-opening-status','#lab-status','#notice','[role="status"]',
    '.json-commandbar','.json-pane>header','.json-statusbar','.md-pane-captions','.dasb-md-stats',
    '.toolbar','.menubar','.menu','.menu-item','.menuitem','.modal','.dialog','[role="dialog"]','.workspace>header>b','.file-menu','.file-menu-panel','.dasb-map-file','[data-dasb-ui]','a[href="/source.html"]',
    '.pk_tb','.pk_modal','.pk_tbar','.pk_fnt10','.pk_btn','.pk_btn_p','.pk_tbc',
    '#workspace .tools-wrapper','#recipe .operation .op-title','#operations .operation',
    '.jse-menu','.jse-popup','.jse-modal','.vditor-toolbar','.vditor-hint','.vditor-panel',
    'label','h1','h2','h3','h4','h5','h6','.nav-link','.navbar','.nav-tabs','.dropdown-menu','.form-label','.form-check-label','.btn','.card-header'
  ].join(',');
  const ownedSelectors='.home-header,.home-intro,.home-category-tabs,.home-group-heading,.home-card-open,.home-office-actions,.home-source,.home-secondary,.home-results,.home-no-results,.home-footer,.home-backup,.home-empty,.lab-header,.lab-toolbar,.lab-dropzone,.lab-field>span,.lab-panel>h2,.lab-panel>p,.lab-help,.lab-table thead,#dasb-tool-menu,#dasb-opening-status,#lab-status,#notice,[role="status"],.json-commandbar,.json-pane>header,.json-statusbar,.md-pane-captions,.dasb-md-stats,.workspace>header>b,.file-menu,.file-menu-panel,.dasb-map-file,[data-dasb-ui]';
  const nativeLocales=new Set(['image','mindmap','excalidraw','svg','wiki','ittools','midi','encrypt','office','pdf','api','markdown']);
  const translations = () => activeMap;
  function translate(value) {
    if (typeof value !== 'string' || !value.trim()) return value;
    const text=value.trim(), map=translations();let translated;
    if(language==='en') translated=map[text];
    else translated=dictionaries.reverse?.[tool]?.[text] || dictionaries.reverse?.common?.[text] || reverseFolded[text.toLowerCase().replace(/…/g,'...').replace(/\s+/g,' ')];
    if(translated) return value.replace(text,translated);
    const shortcut=text.match(/^(.*?)\s*(\([^()]+\))$/);
    if(shortcut){const label=translate(shortcut[1]);if(label!==shortcut[1])return value.replace(text,label+' '+shortcut[2]);}
    const templates = language==='en' ? [
      [/^(\d+) 款工具$/, '$1 tools'],[/^找到 (\d+) 款工具$/, '$1 tools found'],
      [/^([\d,]+) 字符 · ([\d,]+) 行$/, '$1 characters · $2 lines'],
      [/^字数 (\d+) · 字符 (\d+) · 行 (\d+)$/, '$1 words · $2 characters · $3 lines'],
      [/^数组 · (\d+) 项$/, 'Array · $1 items'],[/^对象 · (\d+) 个属性$/, 'Object · $1 properties'],
      [/^已载入 (\d+) 条音轨$/, '$1 tracks loaded'],[/^正在渲染 (\d+)%$/, 'Rendering $1%'],
      [/^已保存到本机 · (.+)$/, 'Saved locally · $1'],[/^已从本机恢复 (.+)$/, 'Restored locally: $1'],
      [/^编译完成 · (.+) 字节$/, 'Compiled · $1 bytes'],[/^第 (\d+) 条字幕$/, 'Cue $1 text'],
      [/^第 (\d+) 条开始时间$/, 'Cue $1 start time'],[/^第 (\d+) 条结束时间$/, 'Cue $1 end time'],
      [/^查看 (.+) 的开源代码$/, 'View $1 source code'],[/^打开(.+)$/, 'Open $1']
    ] : [
      [/^(\d+) tools$/, '$1 款工具'],[/^(\d+) tools found$/, '找到 $1 款工具'],
      [/^([\d,]+) characters · ([\d,]+) lines$/, '$1 字符 · $2 行'],
      [/^(\d+) words · (\d+) characters · (\d+) lines$/, '字数 $1 · 字符 $2 · 行 $3'],
      [/^(\d+) tracks loaded$/, '已载入 $1 条音轨'],[/^Rendering (\d+)%$/, '正在渲染 $1%']
    ];
    for(const [pattern,replacement] of templates)if(pattern.test(text))return value.replace(text,text.replace(pattern,replacement));
    return value;
  }
  function protectedNode(element) {
    return !element || element.closest(protectedContent) || element.closest('#dasb-language-control');
  }
  function translateText(node) {
    const parent=node.parentElement;if(protectedNode(parent)||!parent.closest(nativeLocales.has(tool)?ownedSelectors:interfaceSelectors))return;
    const current=node.nodeValue, previous=originalText.get(node);
    if(!current?.trim())return;
    const source=previous && current===previous.output ? previous.source : current;
    if(tool==='cyberchef'){
      if(parent.closest('option'))return;
      const translated=translate(current);
      if(translated!==current){if(!parent.style.getPropertyValue('--dasb-label-size'))parent.style.setProperty('--dasb-label-size',getComputedStyle(parent).fontSize);parent.dataset.dasbLabel=translated;if(parent.getAttribute('aria-label')!==translated)parent.setAttribute('aria-label',translated);originalText.set(node,{source:current,output:translated,pseudo:true});}
      else if(previous?.pseudo&&parent.dataset.dasbLabel===previous.output){delete parent.dataset.dasbLabel;originalText.delete(node);}
      return;
    }
    const option=parent.closest('option');
    if(option&&(!option.hasAttribute('value')||implicitOptionValues.has(option))){const original=implicitOptionValues.get(option);if(!original||source!==original.source){option.value=source;implicitOptionValues.set(option,{source});}}
    const output=translate(source);if(output!==current)node.nodeValue=output;
    originalText.set(node,{source,output});
  }
  function apply(root=document.body) {
    if(!root||applying)return;applying=true;
    try {
      if(root.nodeType===Node.ELEMENT_NODE&&root.closest('[data-i18n-skip],[contenteditable],.cm-editor,.jse-contents,.vditor-content,.ProseMirror,.tc-tiddler-frame,#svgcontent,.list-item-name,.entry-name,.layername,.layer-name,.track-name,.filename,.file-name,.piskel-name'))return;
      if(root.nodeType===Node.TEXT_NODE)translateText(root);
      else if(root.nodeType===Node.ELEMENT_NODE){
        const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:node=>node.parentElement?.closest('script,style,svg,noscript')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
        let node;while(node=walker.nextNode())translateText(node);
        for(const element of [root,...root.querySelectorAll('[title],[aria-label],[placeholder]')]){
          if(element.closest('[data-i18n-skip],.cm-content,.jse-contents,[contenteditable],.list-item-name,.entry-name,.layername,.layer-name,.track-name,.filename,.file-name,.piskel-name,.tc-tiddler-frame,#svgcontent'))continue;
          const saved=originalAttributes.get(element)||{};
          for(const name of ['title','aria-label','placeholder']){
            const value=element.getAttribute(name);if(!value)continue;
            const source=saved[name]&&saved[name].output===value?saved[name].source:value;
            const output=translate(source);if(output!==value)element.setAttribute(name,output);saved[name]={source,output};
          }originalAttributes.set(element,saved);
        }
      }
    }finally{applying=false;}
  }
  async function set(next) {
    next=next==='en'?'en':'zh-CN';if(next===language)return;
    if(switching)return;switching=true;const select=document.querySelector('#dasb-language-control select');if(select)select.disabled=true;
    try {
    if(window.dasbBeforeLanguageChange)await window.dasbBeforeLanguageChange(next);
    language=next;window.dasbLanguage=next;localStorage.setItem('dasb.language',next);document.documentElement.lang=next;
    const url=new URL(location.href);url.searchParams.set('lang',next);history.replaceState(history.state,'',url);
    window.dispatchEvent(new CustomEvent('dasb:language',{detail:next}));
    for(const listener of listeners)await listener(next);
    apply();updateControl();updateTitle();
    } finally {switching=false;if(select)select.disabled=false;}
  }
  function updateControl(){const select=document.querySelector('#dasb-language-control select');if(select)select.value=language;}
  function updateTitle(){const heading=document.querySelector('.lab-header h1');if(heading)document.title=heading.textContent+' · '+(language==='en'?'DASB Workspace':'大聪明办公站');else if(location.pathname==='/'||location.pathname==='/files/')document.title=language==='en'?'DASB Workspace':'大聪明办公站';}
  function positionControl(){const control=document.querySelector('#dasb-language-control'),parent=document.querySelector('.home-header-actions,#dasb-tool-menu nav');if(control&&parent&&control.parentElement!==parent)parent.append(control);updateTitle();}
  function mountControl(){
    if(document.getElementById('dasb-language-control'))return;
    const control=document.createElement('label');control.id='dasb-language-control';control.setAttribute('data-i18n-skip','');
    control.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18"/></svg><select aria-label="Language / 语言"><option value="zh-CN">简体中文</option><option value="en">English</option></select>';
    const style=document.createElement('style');style.textContent='#dasb-language-control{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;color:#536783;background:#fff;border:1px solid #dce4ef;border-radius:7px;padding:6px 9px;font:12px/1.5 system-ui;max-width:160px}#dasb-language-control svg{width:16px;height:16px;stroke:currentColor;stroke-width:1.5;fill:none;flex:none}#dasb-language-control select{font:inherit;color:inherit;border:0;outline:0;background:transparent;cursor:pointer;max-width:110px}#dasb-language-control:focus-within{outline:2px solid #7f9fe5;outline-offset:2px}.home-header-actions #dasb-language-control{height:36px}#dasb-tool-menu nav #dasb-language-control{margin:4px;max-width:none}body>#dasb-language-control{position:fixed;bottom:52px;right:14px;z-index:2147482000;box-shadow:0 2px 10px #17234b12}@media(max-width:650px){.home-header-actions{gap:6px}.home-header-actions #dasb-language-control{padding:5px;gap:3px}.home-header-actions #dasb-language-control svg{display:none}.home-header-actions #dasb-language-control select{max-width:80px}}';
    document.head.append(style);
    if(tool==='cyberchef'&&!document.getElementById('dasb-native-label-style')){const labels=document.createElement('style');labels.id='dasb-native-label-style';labels.textContent='[data-dasb-label]{font-size:0!important}[data-dasb-label]::after{content:attr(data-dasb-label);font-size:var(--dasb-label-size,12px);line-height:inherit;white-space:inherit}';document.head.append(labels);}
    const parent=document.querySelector('.home-header-actions,#dasb-tool-menu nav')||document.body;parent.append(control);
    control.querySelector('select').addEventListener('change',async event=>{try{await set(event.target.value);}catch(error){event.target.value=language;const status=document.querySelector('[role="status"]');if(status)status.textContent=translate('保存失败，请先导出');console.error('Language switch was not applied',error);}});updateControl();
  }
  window.DASBLocale={get language(){return language;},t:translate,set,apply,dispose:()=>{observer?.disconnect();langObserver?.disconnect();Object.assign(window,nativeDialog);},subscribe:listener=>{listeners.add(listener);return()=>listeners.delete(listener);},ready:null};
  if(tool==='wiki'){
    const sync=()=>{if(window.$tw?.wiki)window.$tw.wiki.setText('$:/language','text',undefined,language==='en'?'$:/languages/en-GB':'$:/languages/zh-Hans');};
    const timer=setInterval(()=>{if(window.$tw?.wiki){clearInterval(timer);sync();}},100);listeners.add(sync);
  }
  window.DASBLocale.ready=fetch('/locales/ui.json').then(response=>{if(!response.ok)throw Error('Language resources unavailable');return response.json();}).then(data=>{
    dictionaries=data;activeMap={...data.common,...data[tool]};const reverse={};for(const [scope,map]of Object.entries(data)){reverse[scope]={};for(const [zh,en]of Object.entries(map))if(typeof en==='string'&&!reverse[scope][en])reverse[scope][en]=zh;}dictionaries.reverse=reverse;
    reverseFolded=Object.fromEntries(Object.entries({...reverse.common,...reverse[tool]}).map(([en,zh])=>[en.toLowerCase().replace(/…/g,'...').replace(/\s+/g,' '),zh]));
    const start=()=>{apply();mountControl();document.documentElement.lang=language;observer=new MutationObserver(records=>{for(const record of records){if(record.type==='characterData')apply(record.target);else if(record.type==='attributes')apply(record.target);else for(const node of record.addedNodes)apply(node);}if(!document.querySelector('#dasb-language-control'))mountControl();positionControl();});observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['title','aria-label','placeholder']});langObserver=new MutationObserver(()=>{if(document.documentElement.lang!==language)document.documentElement.lang=language;});langObserver.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
  }).catch(error=>{console.error(error);if(document.body)mountControl();});
})();
