import { Zip,ZipDeflate,strToU8 } from 'fflate';
import { createReadStream,createWriteStream,readdirSync,mkdirSync } from 'node:fs';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { join } from 'node:path';
mkdirSync('output',{recursive:true});
const output=createWriteStream('output/dasb-local-preview.zip');let backpressure=false;
const zip=new Zip((error,data,final)=>{if(error)throw error;if(!output.write(data))backpressure=true;if(final)output.end();});
async function add(name,file){const entry=new ZipDeflate(name,{level:/\.(gz|bin|zip|png|jpe?g|woff2)$/i.test(name)?0:1});zip.add(entry);for await(const bytes of createReadStream(file)){entry.push(bytes);if(backpressure){await once(output,'drain');backpressure=false;}}entry.push(new Uint8Array(),true);if(backpressure){await once(output,'drain');backpressure=false;}}
async function walk(dir,prefix){for(const e of readdirSync(dir,{withFileTypes:true})){const file=join(dir,e.name),name=prefix+'/'+e.name;if(e.isDirectory())await walk(file,name);else await add(name,file);}}
await walk('dist','site');await add('preview.cjs','scripts/local-preview.cjs');
for(const [name,text]of Object.entries({'start.cmd':'@echo off\r\ncd /d "%~dp0"\r\nnode preview.cjs site\r\npause\r\n','README.txt':'大聪明办公站 · 本地预览包\n\n1. 电脑需安装 Node.js 24 或更新版本（仅首次需要）。\n2. 完整解压本压缩包，双击 start.cmd。\n3. 在 Edge 或 Chrome 打开 http://127.0.0.1:4173/ 。\n\n无需 npm install，无需下载编辑器依赖，无需登录。请保留 site 文件夹全部内容。文件处理和自动保存均在浏览器本机完成。请保持相同的地址和浏览器，以访问此前自动保存的文件。关闭终端后预览服务停止。\n\nmacOS/Linux：运行 node preview.cjs site。端口被占用时请先关闭旧预览服务，或通过 PORT 环境变量指定其他端口（更换端口后浏览器会使用独立缓存）。API 调试等主动联网功能需要网络。\n'})){const entry=new ZipDeflate(name);zip.add(entry);entry.push(strToU8(text),true);}
zip.end();await finished(output);console.log('Created output/dasb-local-preview.zip');
