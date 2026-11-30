import { readFileSync,writeFileSync,readdirSync,statSync,unlinkSync,existsSync } from 'node:fs';
import { resolve,relative } from 'node:path';
import { createHash } from 'node:crypto';
const root=resolve('dist');
const files=[];
function walk(dir){for(const item of readdirSync(dir,{withFileTypes:true})){const file=resolve(dir,item.name);if(item.isDirectory())walk(file);else files.push(file);}}
walk(root);
let removedBytes=0,removedFiles=0;
for(const file of files){
  const name=relative(root,file).replaceAll('\\','/');
  // Keep every engine, font and locale. Only debugging maps and the superseded
  // converter payload are unnecessary at runtime (loader uses .gz.bin).
  if(name.endsWith('.map')||name==='office/sdkjs/common/wasm/x2t/x2t.wasm.br'){
    removedBytes+=statSync(file).size;removedFiles++;unlinkSync(file);
  }
}
const entries={word:'office/dasb-office.html',sheet:'office/dasb-office.html',json:'tools/json/index.html',markdown:'tools/markdown/index.html',mindmap:'editors/mindmap/index.html',image:'editors/image/index.html',api:'api/index.html',pdf:'pdf/edit-pdf-text.html'};
for(const slug of Object.keys(JSON.parse(readFileSync('community.lock.json','utf8'))))if(existsSync(resolve(root,'community',slug,'index.html')))entries[slug]='community/'+slug+'/index.html';
const tools={},unique=new Map();
for(const [kind,page]of Object.entries(entries)){
  const html=readFileSync(resolve(root,page),'utf8'),urls=[...html.matchAll(/(?:src|href)="([^"?#]+\.(?:m?js|css))"/g)].map(match=>new URL(match[1],'https://dasb.cn/'+page).pathname);
  if(kind==='word'||kind==='sheet')urls.push('/office/web-apps/apps/api/documents/api.js');
  let total=0;tools[kind]=[];
  for(const url of [...new Set(urls)]){
    const file=resolve(root,'.'+url);if(!existsSync(file))continue;
    const size=statSync(file).size;if(size>1024*1024||total+size>2*1024*1024)continue;
    total+=size;tools[kind].push({url,size});unique.set(url,readFileSync(file));
  }
}
const digest=createHash('sha256');for(const [url,bytes]of unique)digest.update(url).update(bytes);
const cacheName='dasb-editor-code-'+digest.digest('hex').slice(0,16);
writeFileSync(resolve(root,'editor-warmup.json'),JSON.stringify({cacheName,tools}));
const sw=resolve(root,'native-sw.js');
writeFileSync(sw,readFileSync(sw,'utf8').replace("/*__EDITOR_WARMUP__*/{ cacheName: 'dasb-editor-code-dev', files: [] }",JSON.stringify({cacheName,files:[...unique.keys()]})));
files.length=0;walk(root);
let bytes=0,maxFileBytes=0;
for(const file of files){const size=statSync(file).size;bytes+=size;maxFileBytes=Math.max(maxFileBytes,size);if(size>25*1024*1024)throw Error('EdgeOne per-file limit: '+file);}
if(files.length+1>20000)throw Error('EdgeOne file count limit exceeded');
const report={files:files.length+1,bytesBeforeReport:bytes,maxFileBytes,removedFiles,removedBytes,warmupBudgetBytes:4*1024*1024,accountStorageLimitMustBeChecked:true};
writeFileSync(resolve(root,'deployment-report.json'),JSON.stringify(report,null,2));
console.log('EdgeOne delivery:',JSON.stringify(report));
