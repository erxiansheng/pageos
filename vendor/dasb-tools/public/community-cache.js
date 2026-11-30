/* Browser-only recovery for native upstream applications. Never cache passwords. */
(() => {
  const slug=document.body.dataset.communityTool;if(!slug||!['audiomass','svg','squoosh','wiki','ocr','midi','animation','cyberchef','regex','ittools','archive','gis'].includes(slug))return;
  let database;
  const db=()=>database ||= new Promise((accept,reject)=>{const request=indexedDB.open('dasb-community',1);request.onupgradeneeded=()=>request.result.createObjectStore('projects');request.onsuccess=()=>accept(request.result);request.onerror=()=>reject(request.error);});
  const get=async key=>{const database=await db();return await new Promise((accept,reject)=>{const request=database.transaction('projects').objectStore('projects').get(slug+':'+key);request.onsuccess=()=>accept(request.result);request.onerror=()=>reject(request.error);});};
  const set=async(key,value)=>{const database=await db();await new Promise((accept,reject)=>{const tx=database.transaction('projects','readwrite');tx.objectStore('projects').put(value,slug+':'+key);tx.oncomplete=accept;tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);});};
  const error=()=>{const status=document.querySelector('#dasb-cache-state');if(status)status.textContent='缓存失败，请先导出当前文件';};
  const files=async values=>{await set('files',values.map(file=>({name:file.name,type:file.type,blob:file})));};
  document.addEventListener('change',event=>{const input=event.target;if(input instanceof HTMLInputElement&&input.type==='file'&&input.files.length)void files([...input.files]).catch(error);},true);
  document.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files'))event.preventDefault();});
  document.addEventListener('drop',event=>{if(event.dataTransfer?.files.length){event.preventDefault();void files([...event.dataTransfer.files]).catch(error);}},true);
  const status=document.createElement('span');status.id='dasb-cache-state';status.style.cssText='display:block;padding:8px 12px;color:#9aa8bb;font-size:10px;max-width:230px';status.textContent='本机文件缓存';
  const menu=document.querySelector('#dasb-tool-menu nav');if(menu){menu.append(status);const recover=document.createElement('button');recover.type='button';recover.textContent='下载上次打开的文件';recover.onclick=async()=>{const records=await get('files');if(!records?.length){status.textContent='尚无文件缓存';return;}for(const file of records){const url=URL.createObjectURL(file.blob),a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}};menu.append(recover);}
  let lastBuffer,lastFile,lastSettings,lastMarkers,restored=false,dirty=false,processingRestored=false,savedSquoosh;
  const timer=setInterval(async()=>{
    try{
      if(slug==='audiomass'){
        const editor=window.editor||window.PKAudioEditor,engine=editor?.engine;if(!engine?.wavesurfer)return;
        if(!restored){restored=true;const saved=await get('audio');if(saved&&!engine.is_ready)engine.LoadDB(saved);for(const event of ['DidApplyFX','DidUpdateLen','DidLoadFile','StateRequestPush'])editor.listenFor(event,()=>dirty=true);}
        const buffer=engine.wavesurfer.backend.buffer;
        const markers=editor.mrk?.serEd?.()||[],markerKey=JSON.stringify(markers);
        if(engine.is_ready&&buffer&&(buffer!==lastBuffer||dirty||markerKey!==lastMarkers)){lastBuffer=buffer;lastMarkers=markerKey;dirty=false;const data=[];for(let channel=0;channel<buffer.numberOfChannels;channel++)data.push(buffer.getChannelData(channel).slice().buffer);await set('audio',{samplerate:buffer.sampleRate,data,markers});status.textContent='音频编辑已存本机';}
      }
      if(slug==='svg'){
        const canvas=window.dasbSvgEditor?.svgCanvas;if(!window.dasbSvgReady||!canvas?.getSvgString)return;
        if(!restored){restored=true;const saved=await get('svg');const current=new DOMParser().parseFromString(canvas.getSvgString(),'image/svg+xml');if(saved&&!current.querySelector('path,rect,circle,ellipse,line,polyline,polygon,text,image,use,foreignObject'))canvas.setSvgString(saved);}
        const svg=canvas.getSvgString();if(svg&&svg!==lastSettings){await set('svg',svg);lastSettings=svg;status.textContent='矢量图已存本机';}
      }
      if(slug==='squoosh'){
        const app=window.dasbSquoosh;if(!app)return;
        if(!restored){restored=true;savedSquoosh=await get('squoosh');if(savedSquoosh?.file&&!app.state.file)app.onIntroPickFile(savedSquoosh.file);}
        const compress=window.dasbSquooshCompress;
        if(savedSquoosh?.sides&&!processingRestored){if(!compress?.state.source)return;processingRestored=true;compress.setState({preprocessorState:savedSquoosh.preprocessorState,sides:compress.state.sides.map((side,index)=>({...side,latestSettings:savedSquoosh.sides[index]}))});return;}
        const file=app.state.file,settings=compress?{preprocessorState:compress.state.preprocessorState,sides:compress.state.sides.map(side=>side.latestSettings)}:{};
        const key=JSON.stringify(settings);if(file&&(file!==lastFile||key!==lastSettings)){lastFile=file;lastSettings=key;await set('squoosh',{file,...settings});status.textContent='图片与压缩设置已存本机';}
      }
    }catch{error();}
  },2000);
  window.addEventListener('pagehide',()=>clearInterval(timer),{once:true});
  window.dasbNativeCache={get,set};
})();
