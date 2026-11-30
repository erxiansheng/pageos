import {spawn} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync,mkdirSync,cpSync,readdirSync,createWriteStream,realpathSync} from 'node:fs';
import {resolve,dirname,basename,relative,delimiter} from 'node:path';
import {createHash} from 'node:crypto';
import {unzipSync} from 'fflate';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {lowDisk,storeArgument,compactSource} from './build-space.mjs';
process.chdir(realpathSync(process.cwd()));
const root=process.cwd(),lock=JSON.parse(readFileSync('community.lock.json','utf8'));
const npm=process.env.npm_execpath;
const pnpm=resolve('node_modules/pnpm/bin/pnpm.cjs');
const only=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7).split(',');
const env={...process.env,CI:'true',npm_config_confirm_modules_purge:'false',NODE_OPTIONS:'--max-old-space-size=4096',GOMAXPROCS:'2'};
mkdirSync('output/community-source',{recursive:true});mkdirSync('output/community-state',{recursive:true});mkdirSync('public/community',{recursive:true});
const source=slug=>resolve('output/community-source',slug);
const dest=slug=>resolve('public/community',slug);
async function run(command,args,cwd,log){
  if(lowDisk() && args[0]===pnpm && args.includes('install')) args=[args[0],storeArgument(),...args.slice(1)];
  await new Promise((accept,reject)=>{
    const child=spawn(command,args,{cwd,env:{...env,PATH:resolve(cwd,'node_modules/.bin')+delimiter+process.env.PATH},stdio:['ignore','pipe','pipe']});
    child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
    child.once('error',reject);child.once('exit',code=>code===0?accept():reject(Error(basename(command)+' '+args.join(' ')+' exited '+code)));
  });
}
const node=(args,cwd,log)=>run(process.execPath,args,cwd,log);
async function npmRun(args,cwd,log){if(!npm)throw Error('Use npm run community:build');await node([npm,...args],cwd,log);}
const copy=(from,to)=>cpSync(from,to,{recursive:true,filter:path=>!relative(from,path).split(/[\\/]/).some(part=>part==='.git'||part==='node_modules'||part==='tests'||part==='test'||part==='docs'||part==='.github')});
async function ensureSource(slug,log){
  const entry=lock[slug],cwd=source(slug);mkdirSync(cwd,{recursive:true});
  if(!existsSync(cwd+'/.git')){
    await run('git',['init'],cwd,log);await run('git',['remote','add','origin',entry.repository],cwd,log);
    await run('git',['-c','core.longpaths=true','fetch','--depth=1','origin',entry.commit],cwd,log);
    if(slug==='wiki'){
      await run('git',['sparse-checkout','init','--cone'],cwd,log);
      await run('git',['sparse-checkout','set','boot','core','core-server','plugins','themes','languages','licenses'],cwd,log);
    }
    await run('git',['-c','core.longpaths=true','checkout','--detach','FETCH_HEAD'],cwd,log);
  }
  if(slug==='wiki' && existsSync(cwd+'/.git/info/sparse-checkout'))
    await run('git',['sparse-checkout','set','boot','core','core-server','plugins','themes','languages','licenses'],cwd,log);
  // Build patches live in ignored checkouts; never alter a user's application files.
  if(slug==='ocr')await run('git',['-c','core.longpaths=true','submodule','update','--init','--recursive','--depth=1'],cwd,log);
}
const original=(slug,path)=>new Promise((accept,reject)=>{
  const child=spawn('git',['show','HEAD:'+path],{cwd:source(slug),env});let text='';child.stdout.on('data',chunk=>text+=chunk);child.once('error',reject);child.once('exit',code=>code===0?accept(text):reject(Error('Cannot read '+path)));
});
async function prepareNative(slug,log){
  const cwd=source(slug),out=dest(slug);mkdirSync(out,{recursive:true});
  if(slug==='audiomass'){copy(cwd+'/src',out);const welcome=out+'/welcome.js';writeFileSync(welcome,readFileSync(welcome,'utf8').replace('setTimeout(function () {','setTimeout(function () {\n PKAE = w.editor || PKAE;\n if (!PKAE.ui) return;'));return;}
  if(slug==='regex'){copy(cwd+'/docs',out);return;}
  if(slug==='wiki'){
    writeFileSync(cwd+'/core/modules/savers/put.js',(await original(slug,'core/modules/savers/put.js'))+'\nexports.canSave=function(){return false;};\n');
    const edition=resolve('output/wiki-edition');mkdirSync(edition+'/tiddlers',{recursive:true});
    writeFileSync(edition+'/tiddlywiki.info',JSON.stringify({plugins:['tiddlywiki/browser-storage'],themes:['tiddlywiki/vanilla','tiddlywiki/snowwhite'],languages:['zh-Hans'],build:{index:['--render','$:/core/save/all','index.html','text/plain']}}));
    writeFileSync(edition+'/tiddlers/storage.tid','title: $:/config/BrowserStorage/SaveFilter\n\n[all[tiddlers]!is[system]] [prefix[$:/config/]] [is[draft]] -[is[volatile]]\n');
    await node([cwd+'/tiddlywiki.js',edition,'--output',out,'--build','index'],cwd,log);return;
  }
  if(slug==='ocr'){
    for(const entry of readdirSync(cwd,{withFileTypes:true})){
      if(entry.name.startsWith('.')||['tests','docs','node_modules'].includes(entry.name))continue;
      copy(cwd+'/'+entry.name,out+'/'+entry.name);
    }
    const data=resolve('output/ocr-tessdata');mkdirSync(data,{recursive:true});mkdirSync(out+'/tessdata',{recursive:true});
    for(const lang of ['eng','chi_sim','osd']){
      const file=data+'/'+lang+'.traineddata.gz';
      if(!existsSync(file))await run(process.platform==='win32'?'curl.exe':'curl',['-fL','--retry','2','--max-time','240','-o',file,'https://cdn.jsdelivr.net/npm/@tesseract.js-data/'+lang+'@1.0.0/4.0.0/'+lang+'.traineddata.gz'],root,log);
      cpSync(file,out+'/tessdata/'+lang+'.traineddata.gz');
    }
    const worker=out+'/scribe.js/tess/worker-script/index.js';writeFileSync(worker,readFileSync(worker,'utf8').replace('const langPathDownload = langPath || (','const langPathDownload = langPath || (["eng","chi_sim","osd"].includes(lang) ? self.location.origin + "/community/ocr/tessdata" : (').replace('/4.0.0`);','/4.0.0`));'));
    const main=out+'/main.js';writeFileSync(main,readFileSync(main,'utf8').replace('const doc = viewer.doc;','const doc = viewer.doc;\nwindow.dasbScribe = {scribe, viewer, doc};'));
    return;
  }
  if(slug==='cyberchef'){
    const archive=resolve('output/cyberchef-'+lock[slug].release.tag+'.zip');
    if(!existsSync(archive))await run(process.platform==='win32'?'curl.exe':'curl',['-fL','--retry','2','--max-time','300','-o',archive,lock[slug].release.url],root,log);
    for(const [name,bytes]of Object.entries(unzipSync(readFileSync(archive)))){
      if(name.endsWith('/'))continue;const path=resolve(out,name);
      if(!path.startsWith(out+'/')&&!path.startsWith(out+'\\'))throw Error('Unsafe upstream ZIP entry');
      mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);
      if(/^CyberChef.*\.html$/i.test(name))writeFileSync(out+'/index.html',bytes);
    }return;
  }
  if(slug==='midi'){
    const localeFile='app/src/localize/localization.ts';const raw=(await original(slug,localeFile)).replace('export default','').replace(/as const\s*$/,'');const messages=vm.runInNewContext('('+raw+')',{}, {timeout:1000});Object.assign(messages['zh-Hans'],JSON.parse(readFileSync('locales/midi.zh-CN.json','utf8')));messages.en['initialize-error']='An error occurred during startup';writeFileSync(cwd+'/'+localeFile,'export default '+JSON.stringify(messages,null,2)+' as const\n');
    const provider='app/src/components/App/LocalizationProvider.tsx';
    writeFileSync(cwd+'/'+provider,(await original(slug,provider)).replace('import type { FC, PropsWithChildren } from "react"','import {useEffect,type FC,type PropsWithChildren} from "react"').replace('const { language } = useSettings()','const { language, setLanguage } = useSettings()\n  useEffect(()=>{const sync=()=>setLanguage((window as any).dasbLanguage==="en"?"en":"zh-Hans");sync();window.addEventListener("dasb:language",sync);return()=>window.removeEventListener("dasb:language",sync)},[setLanguage])'));
    if(!existsSync(cwd+'/node_modules'))await node([pnpm,'--dir',cwd,'install','--ignore-scripts','--config.manage-package-manager-versions=false','--config.engine-strict=false'],root,log);
    let entry=await original(slug,'app/src/index.tsx');
    entry=entry.replace(/Sentry\.init\(\{[\s\S]*?\n\}\)/,'// Local editing: telemetry disabled.').replace('if ("serviceWorker" in navigator && process.env["NODE_ENV"] === "production")','if (false)');
    writeFileSync(cwd+'/app/src/index.tsx',entry);
    const gm='app/src/midi/GM.ts';
    writeFileSync(cwd+'/'+gm,`import {createElement} from 'react';
export const getCategoryIndex=(programNumber:number)=>Math.floor(programNumber/8);
const paths=['M3 4h18v16H3zM7 4v9m5-9v9m5-9v9M7 13v7m10-7v7','M6 17h12L16 8a4 4 0 0 0-8 0zM10 21h4','M4 4h16v16H4zM8 4v16m4-16v16m4-16v16','M14 4l6 6m-8 2 6-6M8 10c-6 0-7 9-2 11 5 2 10-3 6-6z','M4 6h16M4 12h16M4 18h16M7 3v18m5-18v18m5-18v18','M8 3l8 18m-5-18 8 18M9 9c-5 2-6 8-2 10s10-3 7-7','M4 8a3 3 0 1 0 6 0 3 3 0 1 0-6 0m10 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 21v-5h10v5m0-5h10v5','M3 12h12l6-6v12l-6-6M6 12v6m4-6v6','M13 3v12a5 5 0 1 1-5-5m5-7h5v4h-5','M3 5l18 14M3 19 21 5','M4 8h16v12H4zM8 8V4h8v4','M12 3l9 9-9 9-9-9z','M13 2 5 14h6l-1 8 9-14h-6z','M4 5h16v14H4zM8 5v14m8-14v14','M4 8c0-5 16-5 16 0v10c0 5-16 5-16 0zM4 8c0 5 16 5 16 0M7 1l10 12m0-12L7 13','M3 12h18M12 3v18M5 5l14 14M5 19 19 5'];
export const categoryEmojis=paths.map(d=>createElement('svg',{viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor',strokeWidth:1.5,'aria-hidden':true,style:{verticalAlign:'middle'}},createElement('path',{d})));
`);
    for(const file of ['app/src/features/track-list/components/InstrumentName.tsx','app/src/features/piano-roll/components/toolbar/InstrumentButton.tsx','app/src/features/instrument-browser/components/CategoryName.tsx'])writeFileSync(cwd+'/'+file,(await original(slug,file)).replace('"🥁"','categoryEmojis[14]').replace('🥁 <Localized','{categoryEmojis[14]} <Localized'));
    const nav='app/src/components/Navigation/Navigation.tsx';writeFileSync(cwd+'/'+nav,(await original(slug,nav)).replace('<UserButton />',''));
    const fileMenu='app/src/components/Navigation/FileMenuButton.tsx';writeFileSync(cwd+'/'+fileMenu,(await original(slug,fileMenu)).replace(/\{user === null && \(\s*<>[\s\S]*?<\/>(\s*)\)\}/,''));
    const soundfiles=[['app/src/stores/RootStore.ts','https://cdn.jsdelivr.net/gh/ryohey/signal@6959f35/public/A320U_drums.sf2','/community/midi/soundfonts/A320U_drums.sf2'],['packages/core/src/repositories/SoundFontRepository.ts','https://cdn.jsdelivr.net/gh/ryohey/signal@4569a31/public/A320U.sf2','/community/midi/soundfonts/A320U.sf2']];
    for(const[path,url,local]of soundfiles)writeFileSync(cwd+'/'+path,(await original(slug,path)).replace(url,local));
    await node([pnpm,'--dir',cwd,'--filter','@signal-app/player','--filter','@signal-app/community','run','build'],root,log);
    writeFileSync(cwd+'/app/dasb.config.mts',`import config from './vite.config.mts';import {resolve}from'node:path';const c=(config as any)({mode:'production'});c.base='/community/midi/';c.plugins=c.plugins.filter((p:any)=>p?.name!=='vite-plugin-checker');c.build.rollupOptions.input={index:resolve('edit.html')};c.build.sourcemap=false;c.build.minify='esbuild';export default c;`);
    await node([cwd+'/app/node_modules/vite/bin/vite.js','build','--config','dasb.config.mts'],cwd+'/app',log);
    copy(cwd+'/app/dist',out);if(existsSync(out+'/edit.html'))cpSync(out+'/edit.html',out+'/index.html');
    mkdirSync(out+'/soundfonts',{recursive:true});
    for(const[name,commit]of[['A320U.sf2','4569a31'],['A320U_drums.sf2','6959f35'],['A320U-license.txt','4569a31']]){
      const file=resolve('output',name);if(!existsSync(file))await run(process.platform==='win32'?'curl.exe':'curl',['-fL','--retry','2','--max-time','120','-o',file,'https://raw.githubusercontent.com/ryohey/signal/'+commit+'/public/'+name],root,log);cpSync(file,out+'/soundfonts/'+name);
    }
    const gpl=resolve('output/GPL-2.0.txt');if(!existsSync(gpl))await run(process.platform==='win32'?'curl.exe':'curl',['-fL','--max-time','60','-o',gpl,'https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt'],root,log);cpSync(gpl,out+'/soundfonts/COPYING.GPLv2');
    return;
  }
  if(!existsSync(cwd+'/node_modules'))await npmRun([existsSync(cwd+'/package-lock.json')?'ci':'install','--ignore-scripts','--no-audit','--no-fund','--legacy-peer-deps'],cwd,log);
  if(slug==='svg'){
    const file='src/editor/Editor.js';let editor=await original(slug,file);const start=editor.indexOf('  setLang (lang) {'),end=editor.indexOf('\n  /**',start);editor=editor.slice(0,start)+`  setLang (lang) { this.langChanged=true;this.configObj.pref('lang',lang);if(window.DASBLocale)void window.DASBLocale.set(lang==='en'?'en':'zh-CN');else if(window.dasbSvgSync)void window.dasbSvgSync(); }\n`+editor.slice(end);writeFileSync(cwd+'/'+file,editor);
    await npmRun(['run','build'],cwd,log);cpSync(cwd+'/dist/editor',out,{recursive:true});mkdirSync(out+'/extensions/deps/browser-fs-access/dist',{recursive:true});cpSync(cwd+'/node_modules/browser-fs-access/dist',out+'/extensions/deps/browser-fs-access/dist',{recursive:true});const entry=out+'/extensions/ext-opensave/ext-opensave.js';writeFileSync(entry,readFileSync(entry,'utf8').replace('../node_modules/browser-fs-access/','../deps/browser-fs-access/'));return;
  }
  if(slug==='squoosh'){
    const entry=await original(slug,'src/client/initial-app/index.tsx');writeFileSync(cwd+'/src/client/initial-app/index.tsx',entry.split('// Analytics')[0]+'\nwindow.ga=Object.assign(()=>{},{q:[] as any[]});\n');
    const config=JSON.parse(await original(slug,'generic-tsconfig.json'));config.compilerOptions.types=[];config.compilerOptions.typeRoots=['./node_modules/@types'];writeFileSync(cwd+'/generic-tsconfig.json',JSON.stringify(config,null,2));
    const urls='lib/entry-data-plugin.js';writeFileSync(cwd+'/'+urls,(await original(slug,urls)).replace(/return fileName\.replace\([^\n]+\);/,"return '/community/squoosh/' + fileName.slice('static/'.length);"));
    const appFile='src/client/initial-app/App/index.tsx';let app=await original(slug,appFile);app=app.replace("const ROUTE_EDITOR = '/editor';","const ROUTE_EDITOR = '/community/squoosh/editor/';").replace('super();','super();\n    (window as any).dasbSquoosh=this;').replaceAll("history.replaceState('', '', '/')","history.replaceState('', '', '/community/squoosh/')");writeFileSync(cwd+'/'+appFile,app);
    const compress='src/client/lazy-app/Compress/index.tsx';writeFileSync(cwd+'/'+compress,(await original(slug,compress)).replace('super(props);','super(props);\n    (window as any).dasbSquooshCompress=this;'));
    await node(['node_modules/rollup/dist/bin/rollup','-c'],cwd,log);copy(cwd+'/.tmp/build/static',out);return;
  }
  if(slug==='animation'){
    await npmRun(['run','build'],cwd,log);copy(cwd+'/dest/prod',out);return;
  }
  if(slug==='archive'){
    await npmRun(['run','build'],cwd,log);copy(cwd+'/build',out);return;
  }
  if(slug==='gis'){
    await npmRun(['run','build'],cwd,log);copy(cwd+'/www',out);return;
  }
  if(slug==='ittools'){
    for(const file of ['src/components/ToolCard.vue','src/components/CollapsibleToolMenu.vue']){let text=await original(slug,file);text=text.replace(/\{\{ tool\.(name|description) \}\}/g,'<span data-dasb-ui>{{ tool.$1 }}</span>').replace('default: () => tool.name',"default: () => h('span', {'data-dasb-ui': ''},tool.name)");writeFileSync(cwd+'/'+file,text);}
    const appFile='src/App.vue';let app=await original(slug,appFile);app=app.replace("darkTheme } from 'naive-ui'","darkTheme,zhCN,enUS,dateZhCN,dateEnUS } from 'naive-ui'").replace('<n-config-provider :theme=',`<n-config-provider :locale="locale==='zh'?zhCN:enUS" :date-locale="locale==='zh'?dateZhCN:dateEnUS" :theme=`);writeFileSync(cwd+'/'+appFile,app);
    const file='src/plugins/i18n.plugin.ts';let plugin=await original(slug,file);plugin=plugin.replace("locale: 'en'","locale: (window as any).dasbLanguage==='en'?'en':'zh'");plugin+='\nwindow.addEventListener("dasb:language",()=>{i18n.global.locale.value=(window as any).dasbLanguage==="en"?"en":"zh"});\n';writeFileSync(cwd+'/'+file,plugin);
    await node([pnpm,'--dir',cwd,'install','--ignore-scripts','--frozen-lockfile','--config.manage-package-manager-versions=false','--config.engine-strict=false'],root,log);
    // Preserve the complete upstream toolbox; route by hash on static Pages.
    const router='src/router.ts';if(existsSync(cwd+'/'+router))writeFileSync(cwd+'/'+router,(await original(slug,router)).replaceAll('createWebHistory','createWebHashHistory'));
    await node(['node_modules/vite/bin/vite.js','build','--base','/community/ittools/'],cwd,log);copy(cwd+'/dist',out);return;
  }
  if(slug==='encrypt'){
    const file='pages/_app.js';let app=await original(slug,file);app='import {useState,useEffect} from "react";\n'+app;app=app.replace('function MyApp({ Component, pageProps }) {','function MyApp({ Component, pageProps }) {\n const [,refresh]=useState(0);useEffect(()=>{const sync=()=>{localStorage.setItem("language",window.dasbLanguage==="en"?"en_US":"zh_CN");refresh(n=>n+1);};window.addEventListener("dasb:language",sync);return()=>window.removeEventListener("dasb:language",sync)},[]);');writeFileSync(cwd+'/'+file,app);
    writeFileSync(cwd+'/next.config.js',`module.exports={reactStrictMode:true,trailingSlash:true,basePath:'/community/encrypt',assetPrefix:'/community/encrypt',images:{unoptimized:true},eslint:{ignoreDuringBuilds:true}};`);
    await npmRun(['run','build'],cwd,log);copy(cwd+'/out',out);return;
  }
  throw Error('No native build strategy: '+slug);
}
function finishNative(slug){
  const out=dest(slug);if(!existsSync(out+'/index.html'))throw Error('Missing built entry: '+slug);
  if(slug==='encrypt'){
    const localAssets=dir=>{for(const item of readdirSync(dir,{withFileTypes:true})){const path=dir+'/'+item.name;if(item.isDirectory())localAssets(path);else if(/\.(?:html|js|css|json)$/.test(item.name))writeFileSync(path,readFileSync(path,'utf8').replace(/(["'`(])\/assets\//g,'$1/community/encrypt/assets/'));}};localAssets(out);
  }
  const csp="default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:"+(slug==='ocr'?' https://cdn.jsdelivr.net':'')+"; img-src 'self' blob: data:; font-src 'self' data:; worker-src 'self' blob:; media-src 'self' blob: data:; frame-src 'self' blob:;";
  let html=readFileSync(out+'/index.html','utf8');
  html=html.replace(/<script\b[^>]*src=["']https?:\/\/[^"']+["'][^>]*>\s*<\/script>/gi,'').replace(/<link\b[^>]*href=["']https?:\/\/[^"']+["'][^>]*>/gi,'');
  html=html.replace(/<img\b[^>]*src=["']https?:\/\/[^"']+["'][^>]*>/gi,'');
  if(slug==='svg')html=html.replace('<head>','<head><script defer src="/svg-locale.js"></script>').replace('svgEditor.init()',`window.dasbSvgEditor=svgEditor;\n  svgEditor.init().then(()=>{window.dasbSvgReady=true;window.dispatchEvent(new Event('dasb:svg-ready'));})`);
  const stripFonts=dir=>{for(const item of readdirSync(dir,{withFileTypes:true})){const path=dir+'/'+item.name;if(item.isDirectory())stripFonts(path);else if(item.name.endsWith('.css'))writeFileSync(path,readFileSync(path,'utf8').replace(/@import\s+url\([^)]*fonts\.googleapis\.com[^)]*\)\s*;/g,'').replace(/@import\s+["']https:\/\/fonts\.googleapis\.com[^"']+["']\s*;/g,''));}};stripFonts(out);
  if(slug==='audiomass')html=html.replaceAll('https://audiomass.co/icon-app.png','./icon.png');
  html=html.replace(/<body([^>]*)>/i,`<body$1 data-community-tool="${slug}">`).replace(/<head>/i,`<head><meta http-equiv="Content-Security-Policy" content="${csp}"><script src="/native-bootstrap.js"></script><script defer src="/community-shell.js"></script>`);
  writeFileSync(out+'/index.html',html);
  if(slug==='squoosh'){mkdirSync(out+'/editor',{recursive:true});writeFileSync(out+'/editor/index.html',html);}
  const license=readdirSync(source(slug)).find(name=>/^licen[sc]e(?:[.\-_]|$)/i.test(name));if(license)cpSync(source(slug)+'/'+license,out+'/LICENSE.upstream');
}
const native=['audiomass','regex','wiki','ocr','cyberchef','svg','squoosh','animation','archive','gis','ittools','encrypt','midi'];
const selected=native.filter(slug=>!only||only.includes(slug));
const fingerprint=createHash('sha256').update(readFileSync(new URL(import.meta.url))).update(readFileSync('locales/midi.zh-CN.json')).digest('hex');
let failed=0,index=0;
async function worker(){while(index<selected.length){const slug=selected[index++],state='output/community-state/'+slug+'.json',key=lock[slug].commit+fingerprint;
  if(!process.argv.includes('--force')&&existsSync(state)&&existsSync(dest(slug)+'/index.html')&&JSON.parse(readFileSync(state)).key===key){console.log(slug+': cached');continue;}
  const log=createWriteStream('output/community-build-'+slug+'.log');console.log(slug+': building');
  try{await ensureSource(slug,log);await prepareNative(slug,log);finishNative(slug);writeFileSync(state,JSON.stringify({key,builtAt:new Date().toISOString()}));
    if(lowDisk() && slug==='ittools'){
      const {parse}=createRequire(import.meta.url)(source(slug)+'/node_modules/yaml');
      writeFileSync('output/ittools-locales.json',JSON.stringify({en:parse(readFileSync(source(slug)+'/locales/en.yml','utf8')),zh:parse(readFileSync(source(slug)+'/locales/zh.yml','utf8'))}));
    }
    compactSource(source(slug),slug==='svg'?['src/editor/locale/lang.en.js','src/editor/locale/lang.zh-CN.js']:slug==='encrypt'?['locales/en_US/index.js','locales/zh_CN/index.js']:[]);
    console.log(slug+': ready');}
  catch(error){failed++;console.error(slug+': '+error.message+' (see output/community-build-'+slug+'.log)');
    await new Promise(done=>log.end(done));
    console.error(readFileSync('output/community-build-'+slug+'.log','utf8').slice(-16000));
  }finally{if(!log.writableEnded)log.end();}
}}
await Promise.all(Array.from({length:process.env.CI?1:2},()=>worker()));
if(failed)process.exitCode=1;
