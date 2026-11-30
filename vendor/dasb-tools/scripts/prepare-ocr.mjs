import { mkdirSync, existsSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
const commit='87416418657359cb625c412a48b6e1d6d41c29bd';
const cache='output/ocr-data';mkdirSync(cache,{recursive:true});
for(const name of ['eng','chi_sim','chi_tra','osd']) {
 const path=cache+'/'+name+'.traineddata.gz';
 if(!existsSync(path)) {
  const temp=cache+'/'+name+'.traineddata';
  execFileSync(process.platform==='win32'?'curl.exe':'curl',['--fail','--location','--silent','--show-error','--retry','3','--max-time','300','--output',temp,`https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/${commit}/${name}.traineddata`],{stdio:'inherit'});
  const bytes=readFileSync(temp);if(bytes.length<10000)throw Error('Invalid OCR language data: '+name);
  writeFileSync(path,gzipSync(bytes));
 }
}
const base='public/pdf/ocr/';mkdirSync(base+'core',{recursive:true});
cpSync('output/upstream-pdf/node_modules/tesseract.js/dist/worker.min.js',base+'worker.min.js');
cpSync('output/upstream-pdf/node_modules/tesseract.js-core',base+'core',{recursive:true,filter:p=>!p.endsWith('.map')});
cpSync(cache,base+'data',{recursive:true,filter:p=>!p.endsWith('.traineddata')});
cpSync('output/upstream-pdf/node_modules/tesseract.js/LICENSE.md',base+'LICENSE.md');
writeFileSync(base+'DATA-SOURCE.txt',`https://github.com/tesseract-ocr/tessdata_fast/tree/${commit}\nApache-2.0; see repository LICENSE. Data redistributed as gzip without model modifications.\n`);
