import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const common=JSON.parse(readFileSync('locales/interface.json','utf8'));
const output={common};
function flatten(value,prefix='',out={}){for(const[key,item]of Object.entries(value||{})){const name=prefix?prefix+'.'+key:key;if(typeof item==='string')out[name]=item;else if(item&&typeof item==='object')flatten(item,name,out);}return out;}
function pair(scope,en,zh){const english=flatten(en),chinese=flatten(zh),map=output[scope]||={};for(const[key,value]of Object.entries(english)){const translated=chinese[key];if(translated&&translated!==value&&/[\u3400-\u9fff]/.test(translated))map[translated]=value;}}
const json=file=>JSON.parse(readFileSync(file,'utf8'));
// Pikado uses English source messages as keys.
output.image=Object.fromEntries(Object.entries(json('vendor/pikado/src/locales/zh-CN.json')).filter(([,value])=>typeof value==='string').map(([key,value])=>[value,key.split('|')[0]]));
for(const[scope,en,zh]of[
 ['api','output/upstream-api/packages/hoppscotch-common/locales/en.json','output/upstream-api/packages/hoppscotch-common/locales/cn.json'],
])if(existsSync(en)&&existsSync(zh))pair(scope,json(en),json(zh));
async function sourceModule(file){return (await import(pathToFileURL(resolve(file))+'?v='+Date.now())).default;}
for(const[scope,en,zh]of[
 ['mindmap','vendor/mindmap/src/lang/en_us.js','vendor/mindmap/src/lang/zh_cn.js'],
 ['svg','output/community-source/svg/src/editor/locale/lang.en.js','output/community-source/svg/src/editor/locale/lang.zh-CN.js'],
 ['encrypt','output/community-source/encrypt/locales/en_US/index.js','output/community-source/encrypt/locales/zh_CN/index.js']
])if(existsSync(en)&&existsSync(zh))pair(scope,await sourceModule(en),await sourceModule(zh));
if(existsSync('output/ittools-locales.json')){const cached=json('output/ittools-locales.json');pair('ittools',cached.en,cached.zh);}
else if(existsSync('output/community-source/ittools/node_modules/yaml')){const require=createRequire(import.meta.url),{parse}=require(resolve('output/community-source/ittools/node_modules/yaml'));pair('ittools',parse(readFileSync('output/community-source/ittools/locales/en.yml','utf8')),parse(readFileSync('output/community-source/ittools/locales/zh.yml','utf8')));}
for(const file of ['locales/native.json'])if(existsSync(file))for(const[scope,messages]of Object.entries(json(file)))Object.assign(output[scope]||={},messages);
mkdirSync('public/locales',{recursive:true});writeFileSync('public/locales/ui.json',JSON.stringify(output));
for(const lang of ['en','zh-CN']){const file='output/community-source/svg/src/editor/locale/lang.'+lang+'.js';if(existsSync(file))writeFileSync('public/locales/svg-'+lang+'.json',JSON.stringify(await sourceModule(file)));}
const counts=Object.fromEntries(Object.entries(output).map(([scope,map])=>[scope,Object.keys(map).length]));
writeFileSync('public/locales/coverage.json',JSON.stringify({catalogEntries:counts,note:'Entry counts are not proof that every upstream message has been translated.'},null,2));
console.log('Interface catalogs prepared:',counts);
