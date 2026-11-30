import {createElement,Image,FileText,Music,Film,Braces,Shapes,Network,Layers,PencilRuler,PenTool,Minimize2,Files,FileCode,File,BookOpen,ScanText,AudioLines,SlidersHorizontal,Mic,Piano,Disc3,Clapperboard,Play,Captions,GalleryVerticalEnd,Send,Workflow,Regex,Binary,Wrench,FolderArchive,LockKeyhole,QrCode,Map,Search,ArrowUpRight,ArrowRight,FolderOpen,House} from 'lucide';
import {toolCategories,toolDirectory} from './tool-directory';
const glyphs:Record<string,any>={image:Image,'file-text':FileText,music:Music,film:Film,braces:Braces,shapes:Shapes,network:Network,layers:Layers,'pencil-ruler':PencilRuler,'pen-tool':PenTool,'minimize-2':Minimize2,files:Files,'file-code':FileCode,file:File,'book-open':BookOpen,'scan-text':ScanText,'audio-lines':AudioLines,'sliders-horizontal':SlidersHorizontal,mic:Mic,piano:Piano,'disc-3':Disc3,clapperboard:Clapperboard,play:Play,captions:Captions,'gallery-vertical-end':GalleryVerticalEnd,send:Send,workflow:Workflow,regex:Regex,binary:Binary,wrench:Wrench,'folder-archive':FolderArchive,'lock-keyhole':LockKeyhole,'qr-code':QrCode,map:Map,search:Search,'arrow-up-right':ArrowUpRight,'arrow-right':ArrowRight,'folder-open':FolderOpen,house:House};
const icon=(name:string)=>createElement(glyphs[name]||Shapes,{'aria-hidden':'true'}).outerHTML;

function renderToolCard(t:typeof toolDirectory[number]) {
  const content=`<div class="home-card-top"><span class="home-tool-icon">${icon(t.icon)}</span>${t.secondary?'':`<span class="home-open-arrow">${icon('arrow-up-right')}</span>`}</div><h3>${t.name}</h3><p>${t.description}</p>`;
  const entry=t.secondary?`<div class="home-card-open">${content}</div><div class="home-office-actions"><a href="${t.href}" aria-label="打开 Word">${icon('file-text')}<span>Word</span>${icon('arrow-up-right')}</a><a href="${t.secondary.href}" aria-label="打开 Excel">${icon('files')}<span>Excel</span>${icon('arrow-up-right')}</a></div>`:`<a class="home-card-open" href="${t.href}" aria-label="打开${t.name}">${content}</a>`;
  return `<article class="home-tool-card" data-tool-card="${t.id}">${entry}<footer><a class="home-source" href="https://github.com/${t.repo}" target="_blank" rel="noopener noreferrer" title="查看 ${t.repo} 的开源代码">${icon('file-code')}<span>${t.repo}</span>${icon('arrow-up-right')}</a></footer></article>`;
}

export function renderHome({filesOnly,rows,openButton,backupControls}:{filesOnly:boolean;rows:string;openButton:string;backupControls:string}){
  return `<div class="home-page"><header class="home-header"><a class="brand" href="/">大聪明<span>.</span><small>办公站</small></a><div class="home-header-actions"><a href="/files/">${icon('folder-open')}本地文件</a>${openButton}</div></header><main class="home-main">${filesOnly?'':`<section class="home-intro"><div><div class="home-eyebrow"><span></span>想法有入口，工作有着落</div><h1>一站打开，<em>自在创作。</em></h1><p>图文音视，开发日常。找到合适的工具，把事情做好。</p></div><div class="home-intro-note"><strong>${toolDirectory.length}<span>款开源工具</span></strong><p>无需登录 · 文件在本机处理</p></div></section><div class="home-directory-nav"><div class="home-category-tabs" role="group" aria-label="工具分类"><button data-category-filter="all" aria-pressed="true">全部<span>${toolDirectory.length}</span></button>${toolCategories.map(c=>`<button data-category-filter="${c.id}" aria-pressed="false" style="--category:${c.color}">${icon(c.icon)}${c.name}<span>${toolDirectory.filter(t=>t.category===c.id).length}</span></button>`).join('')}</div><label class="home-search">${icon('search')}<input type="search" aria-label="搜索工具" placeholder="搜索工具、用途或开源项目"><kbd>/</kbd></label></div><p class="home-results" role="status" hidden></p><div class="home-groups">${toolCategories.map(c=>`<section class="home-tool-group" data-category="${c.id}" style="--category:${c.color}"><div class="home-group-heading"><div><span class="home-group-icon">${icon(c.icon)}</span><h2>${c.name}</h2><p>${c.description}</p></div><small>${toolDirectory.filter(t=>t.category===c.id).length} 款工具</small></div><div class="home-tool-grid">${toolDirectory.filter(t=>t.category===c.id).map(renderToolCard).join('')}</div></section>`).join('')}</div><section class="home-no-results" hidden><h2>没有找到合适的工具</h2><p>试试其他关键词，或切换到全部分类。</p><button type="button" data-reset-search>查看全部工具</button></section>`}<section class="recent home-recent"><div class="home-group-heading"><div><h2>${filesOnly?'本地文件与回收站':'接着上次的工作'}</h2></div>${filesOnly?'':'<a href="/files/">查看全部文件 '+icon('arrow-right')+'</a>'}</div>${rows}</section><div class="backup home-backup">${backupControls}<p>文件保存在此浏览器，清理网站数据前请先下载备份。</p></div><footer class="home-footer"><span>大聪明办公站 · dasb.cn</span><a href="/source.html">开源许可与源码</a><span>识别与 AI 功能可能需要先下载模型</span></footer></main></div><div id="notice" role="status"></div>`;
}
export function bindToolDirectory(root:HTMLElement){
  const search=root.querySelector<HTMLInputElement>('.home-search input');if(!search)return;
  let selected='all';
  const apply=()=>{
    const query=search.value.trim().toLocaleLowerCase();let count=0;
    for(const tool of toolDirectory){
      const card=root.querySelector<HTMLElement>(`[data-tool-card="${tool.id}"]`)!;
      card.hidden=(selected!=='all'&&tool.category!==selected)||!!query&&![tool.name,tool.description,tool.repo].some(s=>s.toLocaleLowerCase().includes(query));
      if(!card.hidden)count++;
    }
    root.querySelectorAll<HTMLElement>('[data-category]').forEach(group=>group.hidden=![...group.querySelectorAll<HTMLElement>('[data-tool-card]')].some(card=>!card.hidden));
    root.querySelectorAll('[data-category-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.getAttribute('data-category-filter')===selected)));
    const result=root.querySelector<HTMLElement>('.home-results')!;result.hidden=!query;result.textContent=`找到 ${count} 款工具`;
    root.querySelector<HTMLElement>('.home-no-results')!.hidden=count>0;
  };
  search.addEventListener('input',apply);
  root.querySelectorAll<HTMLButtonElement>('[data-category-filter]').forEach(button=>button.onclick=()=>{selected=button.dataset.categoryFilter!;apply();});
  root.querySelector<HTMLButtonElement>('[data-reset-search]')!.onclick=()=>{search.value='';selected='all';apply();search.focus();};
  document.addEventListener('keydown',event=>{if(event.key==='/'&&!event.ctrlKey&&!event.metaKey&&!(event.target instanceof HTMLInputElement)&&!(event.target instanceof HTMLTextAreaElement)){event.preventDefault();search.focus();}});
}
