import React from 'react';
import {createRoot}from'react-dom/client';
import {Excalidraw,serializeAsJSON}from'@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import {app,layout,restore,save,note}from'../shared';
export async function mount(){
  window.EXCALIDRAW_ASSET_PATH='/community/assets/excalidraw/';
  const scene=await restore();const {content,bar}=layout('手绘白板','图形、箭头与文字自由组合，可从原生菜单打开和导出文件');bar.remove();content.style.padding='0';content.style.height='calc(100vh - 86px)';content.style.flex='none';
  let timer,latest=scene;const root=createRoot(content);window.dasbSave=()=>save(latest);
  const render=()=>root.render(<Excalidraw initialData={scene.elements?scene:undefined} langCode={window.dasbLanguage==='en'?'en':'zh-CN'} onChange={(elements,appState,files)=>{
    latest=JSON.parse(serializeAsJSON(elements,appState,files,'local'));clearTimeout(timer);timer=setTimeout(()=>{void save(latest);},900);
  }} />);
  render();window.addEventListener('dasb:language',render);
  if(scene.elements)note('已从本机恢复白板');
}
