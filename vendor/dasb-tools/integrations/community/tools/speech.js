import {stringifySync}from'subtitle';
import {layout,panel,field,textArea,action,openButton,dropzone,download,restoreFiles,cacheFiles,save,restore,note,ensureNativeDelivery}from'../shared';
export async function mount(){
  const state=await restore();const {bar,content}=layout('语音转文字与总结','本机识别与摘要。可提前缓存模型，断网后继续使用');
  const row=document.createElement('div');row.className='lab-code-grid';const transcript=textArea('识别文本（可继续校对）',state.text||''),summary=textArea('AI 摘要（请核对原文）',state.summary||'');row.append(transcript.wrap,summary.wrap);const settings=panel();const language=field('识别语言',{value:state.language||'chinese',options:[['chinese','中文'],['english','英语'],['auto','自动检测'],['japanese','日语'],['korean','韩语'],['french','法语'],['german','德语']]});settings.append(language.wrap);content.append(settings,row);
  let audioFile,worker,recording,recordStream,chunks=state.chunks||[],busy=false;
  const store=()=>save({text:transcript.input.value,summary:summary.input.value,language:language.input.value,chunks});
  let timer;transcript.input.oninput=summary.input.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>void store(),500);};language.input.onchange=store;
  const selected=document.createElement('span');selected.className='lab-file-name';settings.append(selected);
  const load=async files=>{audioFile=files[0];selected.textContent=audioFile.name+' · '+(audioFile.size/1024/1024).toFixed(1)+' MB';note('音频已存本机');};
  settings.prepend(dropzone('audio/*,video/*',load));bar.append(openButton('打开录音','audio/*,video/*',load));
  const recordingButton=action('开始录音',async()=>{
    if(recording?.state==='recording'){recording.stop();recordStream.getTracks().forEach(track=>track.stop());recordingButton.textContent='开始录音';return;}
    recordStream=await navigator.mediaDevices.getUserMedia({audio:true});recording=new MediaRecorder(recordStream);const parts=[];
    recording.ondataavailable=event=>parts.push(event.data);recording.onstop=async()=>{const file=new File(parts,'录音.webm',{type:recording.mimeType});await cacheFiles([file]);await load([file]);};recording.start();recordingButton.textContent='停止录音';note('正在录音…');
  });bar.append(recordingButton);
  const pending=new Map();let next=0;
  async function compute(task,payload){
    if(busy)throw Error('当前任务尚未结束');busy=true;
    try{
      await ensureNativeDelivery();
      if(!worker){worker=new Worker(new URL('./speech-worker.js',import.meta.url),{type:'module'});worker.onmessage=({data})=>{
        if(data.progress){const progress=data.progress;note(progress.status==='progress'?`正在下载 ${progress.file||'模型'} · ${Math.round(progress.progress||0)}%`:`正在准备模型：${progress.status||''}`);}
        if(data.phase)note(data.phase);
        const request=pending.get(data.id);if(data.error){pending.delete(data.id);request?.reject(Error(data.error));}else if('result'in data){pending.delete(data.id);request?.resolve(data.result);}
      };worker.onerror=event=>{for(const request of pending.values())request.reject(Error(event.message));pending.clear();};}
      const id=++next;return await new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});worker.postMessage({id,task,...payload});});
    }finally{busy=false;}
  }
  const transcribe=action('开始识别',async()=>{
    if(!audioFile)throw Error('请先打开录音，或录制一段声音');
    const context=new AudioContext();let buffer;try{buffer=await context.decodeAudioData(await audioFile.arrayBuffer());}finally{await context.close();}
    const offline=new OfflineAudioContext(1,Math.ceil(buffer.duration*16000),16000),source=offline.createBufferSource();source.buffer=buffer;source.connect(offline.destination);source.start();const normalized=await offline.startRendering();
    note('正在准备语音识别模型…');const result=await compute('transcribe',{audio:normalized.getChannelData(0),language:language.input.value});transcript.input.value=result.text;chunks=result.chunks||[];await store();note('识别完成，结果已保存在本机');
  },{primary:true});
  bar.append(transcribe,action('AI 总结',async()=>{if(!transcript.input.value.trim())throw Error('请先识别录音或填写需要总结的文字');note('正在准备本地总结模型…');summary.input.value=await compute('summary',{text:transcript.input.value.slice(0,18000)});await store();note('摘要已生成，请对照原文核对');}),action('停止任务',()=>{worker?.terminate();worker=null;for(const request of pending.values())request.reject(Error('任务已停止'));pending.clear();busy=false;note('已停止，已有文字保留在本机');}));
  bar.append(action('导出文字',()=>download(transcript.input.value,'录音文字.txt','text/plain')),action('导出字幕',()=>{if(!chunks.length)throw Error('请先完成带时间戳的语音识别');const cues=chunks.map(chunk=>({type:'cue',data:{start:Math.round((chunk.timestamp[0]||0)*1000),end:Math.round((chunk.timestamp[1]??chunk.timestamp[0]+2)*1000),text:chunk.text}}));download(stringifySync(cues,{format:'SRT'}),'录音字幕.srt','text/plain');}),action('导出摘要',()=>download(summary.input.value,'录音摘要.md','text/markdown')));
  const files=await restoreFiles();if(files.length)await load(files);
}
