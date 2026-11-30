import {spawnSync}from'node:child_process';
import {readFileSync,writeFileSync,readdirSync,existsSync,cpSync,mkdirSync,realpathSync}from'node:fs';
import {resolve,dirname}from'node:path';
import {createHash}from'node:crypto';
process.chdir(realpathSync(process.cwd()));
const cwd=resolve('integrations/community'),npm=process.env.npm_execpath;
const hash=createHash('sha256');
function fingerprint(dir){for(const item of readdirSync(dir,{withFileTypes:true})){if(item.name==='node_modules')continue;const path=resolve(dir,item.name);if(item.isDirectory())fingerprint(path);else hash.update(path.slice(cwd.length)).update(readFileSync(path));}}
fingerprint(cwd);hash.update(readFileSync(new URL(import.meta.url)));const key=hash.digest('hex');const state=resolve('output/community-state/labs.json');
if(existsSync(state)&&existsSync('public/community/qrcode/index.html')&&JSON.parse(readFileSync(state)).key===key){console.log('Community adapters: using verified build cache');process.exit(0);}
const run=(args)=>{const child=spawnSync(process.execPath,args,{cwd,env:{...process.env,CI:'true',GOMAXPROCS:'2',NODE_OPTIONS:'--max-old-space-size=4096'},stdio:'inherit'});if(child.error)throw child.error;if(child.status)throw Error('Community adapter build failed');};
if(!existsSync(cwd+'/node_modules')){if(!npm)throw Error('Run using npm run community:labs');run([npm,'ci','--ignore-scripts','--legacy-peer-deps','--no-audit','--no-fund']);}
run(['node_modules/vite/bin/vite.js','build']);
const assets=resolve('public/community/assets');mkdirSync(assets,{recursive:true});
for(const[from,to]of[
  ['@excalidraw/excalidraw/dist/prod/fonts','excalidraw/fonts'],
  ['@ffmpeg/core/dist/esm','ffmpeg'],
  ['@ffmpeg/ffmpeg/dist/esm','ffmpeg/esm'],
  ['onnxruntime-web/dist','onnx'],
]){
  cpSync(cwd+'/node_modules/'+from,assets+'/'+to,{recursive:true,filter:path=>!path.endsWith('.map')&&(!path.includes('onnxruntime-web')||/\.(wasm|mjs)$/.test(path)||!path.includes('.'))});
}
const template=readFileSync('public/community/lab/index.html','utf8');
for(const slug of ['excalidraw','multitrack','speech','tags','converter','videoeditor','player','subtitles','wasm','qrcode']){
  mkdirSync('public/community/'+slug,{recursive:true});
  writeFileSync('public/community/'+slug+'/index.html',template.replace('__TOOL__',slug));
}
const deps=JSON.parse(readFileSync(cwd+'/package.json','utf8')).dependencies;
const licenses={};
for(const[name,version]of Object.entries(deps)){
  const dir=cwd+'/node_modules/'+name,meta=JSON.parse(readFileSync(dir+'/package.json','utf8'));
  licenses[name]={version:meta.version,license:meta.license,repository:meta.repository};
  for(const file of readdirSync(dir).filter(name=>/^licen[sc]e(?:[.\-_]|$)/i.test(name))){const out=resolve('public/community/licenses',name.replaceAll('/','_'),file);mkdirSync(dirname(out),{recursive:true});cpSync(dir+'/'+file,out);}
}
writeFileSync('public/community/package-sources.json',JSON.stringify(licenses,null,2));
mkdirSync(dirname(state),{recursive:true});writeFileSync(state,JSON.stringify({key,builtAt:new Date().toISOString()}));
console.log('10 local community adapters built; engine assets and licenses copied');
