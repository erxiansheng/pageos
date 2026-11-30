import './style.css';
import {Buffer}from'buffer';
import process from'process';
globalThis.Buffer ||= Buffer;
globalThis.process ||= process;
import {note,flush}from'./shared';
const slug=document.body.dataset.communityTool;
if(slug==='excalidraw')window.EXCALIDRAW_ASSET_PATH='/community/assets/excalidraw/';
document.addEventListener('keydown',async event=>{if(!event.defaultPrevented&&(event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();try{if(window.dasbSave)await window.dasbSave();else await flush();note('已保存到本机');}catch{note('保存失败，请导出文件',true);}}});
const tools={
  excalidraw:()=>import('./tools/excalidraw.jsx'),multitrack:()=>import('./tools/multitrack.js'),speech:()=>import('./tools/speech.js'),tags:()=>import('./tools/tags.js'),converter:()=>import('./tools/converter.js'),videoeditor:()=>import('./tools/videoeditor.js'),player:()=>import('./tools/player.js'),subtitles:()=>import('./tools/subtitles.js'),wasm:()=>import('./tools/wasm.js'),qrcode:()=>import('./tools/qrcode.js'),
};
try{if(!tools[slug])throw Error('找不到此工具');const tool=await tools[slug]();await tool.mount();document.body.dataset.ready='true';}
catch(error){const panel=document.createElement('section');panel.className='lab-panel lab-failure';const title=document.createElement('h1');title.textContent='暂时无法打开工具';const detail=document.createElement('p');detail.textContent=error.message;const home=document.createElement('a');home.href='/';home.textContent='返回工具首页';panel.append(title,detail,home);document.getElementById('community-app').append(panel);note(error.message,true);document.body.dataset.error='true';}
