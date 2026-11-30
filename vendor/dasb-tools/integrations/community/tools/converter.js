import {FFmpeg}from'@ffmpeg/ffmpeg';
import {fetchFile}from'@ffmpeg/util';
import {layout,panel,field,formFields,action,openButton,dropzone,download,restoreFiles,save,restore,note,ensureNativeDelivery}from'../shared';
export async function mount(){
  const state=await restore();const {bar,content}=layout('音视频转换工坊','基于 FFmpeg.wasm，在本机转换、压缩、裁切与提取音轨');content.classList.add('columns');const settings=panel('转换设置'),result=panel('运行与结果');content.append(settings,result);
  const fields={format:field('输出格式',{value:state.format||'mp4',options:[['mp4','MP4 · H.264'],['webm','WebM · VP9'],['mp3','MP3 音频'],['wav','WAV 音频'],['aac','AAC 音频'],['gif','GIF 动图']]}),quality:field('视频质量 CRF（越低越清晰）',{type:'number',value:state.quality||26}),width:field('宽度（留空保持原尺寸）',{type:'number',value:state.width||''}),start:field('起点（秒，留空从头开始）',{type:'number',value:state.start||''}),duration:field('时长（秒，留空转换至结尾）',{type:'number',value:state.duration||''}),extra:field('额外 FFmpeg 参数（JSON 数组）',{type:'textarea',value:state.extra||'[]'})};fields.extra.input.style.minHeight='100px';formFields(settings,Object.values(fields));
  const progress=document.createElement('progress');progress.className='lab-progress';progress.max=1;progress.value=0;const log=document.createElement('pre');log.className='lab-output';result.append(progress,log);let file,ffmpeg,output;
  const name=document.createElement('span');name.className='lab-file-name';result.prepend(name);
  async function load(files){file=files[0];name.textContent=file.name+' · '+(file.size/1024/1024).toFixed(2)+' MB';note('文件已就绪');}
  content.prepend(dropzone('audio/*,video/*,.mkv,.avi,.mov,.flac',load));content.firstChild.style.gridColumn='1 / -1';
  const current=()=>Object.fromEntries(Object.entries(fields).map(([key,value])=>[key,value.input.value]));for(const field of Object.values(fields))field.input.oninput=()=>void save(current());
  bar.append(openButton('打开音视频','audio/*,video/*,.mkv,.avi,.mov,.flac',load));
  const convert=action('开始转换',async()=>{
    if(!file)throw Error('请先打开音视频文件');convert.disabled=true;log.textContent='';progress.value=0;
    try{
      if(!ffmpeg){note('正在准备转换引擎…');await ensureNativeDelivery();ffmpeg=new FFmpeg();ffmpeg.on('log',({message})=>{log.textContent=(log.textContent+'\n'+message).slice(-18000);log.scrollTop=log.scrollHeight;});ffmpeg.on('progress',({progress:ratio})=>progress.value=Math.max(0,Math.min(1,ratio)));await ffmpeg.load({coreURL:'/community/assets/ffmpeg/ffmpeg-core.js',wasmURL:'/community/assets/ffmpeg/ffmpeg-core.wasm',classWorkerURL:'/community/assets/ffmpeg/esm/worker.js'});}
      const config=current(),input='input.'+(file.name.split('.').pop()||'bin'),out='output.'+config.format;
      const args=['-i',input];if(config.start)args.push('-ss',String(Math.max(0,Number(config.start))));if(config.duration)args.push('-t',String(Math.max(.01,Number(config.duration))));
      if(config.format==='mp4')args.push('-c:v','libx264','-preset','ultrafast','-crf',config.quality,'-pix_fmt','yuv420p','-movflags','faststart');
      if(config.format==='webm')args.push('-c:v','libvpx-vp9','-crf',config.quality,'-b:v','0');
      if(['mp3','wav','aac'].includes(config.format))args.push('-vn');
      if(config.width)args.push('-vf','scale='+Math.max(2,Number(config.width))+':-2');
      const extra=JSON.parse(config.extra);if(!Array.isArray(extra)||!extra.every(arg=>typeof arg==='string'))throw Error('额外参数应为字符串数组');args.push(...extra,out);
      await ffmpeg.writeFile(input,await fetchFile(file));note('正在转换，请保持此页面打开…');
      const exit=await ffmpeg.exec(args);if(exit!==0)throw Error('转换失败，请查看运行日志或调整编码参数');
      output={data:await ffmpeg.readFile(out),name:file.name.replace(/\.[^.]+$/,'')+'.'+config.format};
      await ffmpeg.deleteFile(input);await ffmpeg.deleteFile(out);await save({...config,output});progress.value=1;note('转换完成，可下载结果');
    }finally{convert.disabled=false;}
  },{primary:true});
  bar.append(convert,action('下载结果',()=>{if(!output)throw Error('请先完成转换');download(output.data,output.name);}),action('停止转换',()=>{if(ffmpeg){ffmpeg.terminate();ffmpeg=null;}convert.disabled=false;note('已停止，原文件保留在本机');}));
  const files=await restoreFiles();if(files.length)await load(files);if(state.output)output=state.output;
  window.dasbConverter={get:()=>ffmpeg,load,setFile:value=>file=value};
}
