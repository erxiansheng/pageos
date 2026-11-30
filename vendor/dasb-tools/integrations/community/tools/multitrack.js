import WaveformPlaylist from 'waveform-playlist';
import 'waveform-playlist/styles/playlist.scss';
import {layout,panel,field,action,openButton,dropzone,download,restoreFiles,save,restore,note,cacheFiles}from'../shared';
export async function mount(){
  const state=await restore();const {bar,content}=layout('多轨混音','将本地音频放到同一时间轴，调整位置、静音、独奏、音量和声像');
  const stage=panel();stage.id='playlist';stage.style.overflowX='auto';content.append(stage);
  const initialize=WaveformPlaylist.init||WaveformPlaylist.default?.init||WaveformPlaylist.default||WaveformPlaylist;
  const playlist=initialize({container:stage,samplesPerPixel:3000,waveHeight:96,timescale:true,state:'cursor',isAutomaticScroll:true,colors:{waveOutlineColor:'#f7f9fc',timeColor:'#8b9cb2',fadeColor:'#6b95dc'},controls:{show:true,width:180,widgets:{stereoPan:true,volume:true,collapse:true,remove:true}},zoomLevels:[500,1000,2000,3000,5000,10000],mono:false});
  const emitter=playlist.getEventEmitter();
  playlist.initExporter();
  let originalFiles=[];
  async function load(files,restoreState=false){
    originalFiles.push(...files);await playlist.load(files.map((file,index)=>({...restoreState?state.tracks?.[index]:{},src:file,name:file.name,start:restoreState?state.tracks?.[index]?.start||0:0})));
    await cacheFiles(originalFiles);
    note('已载入 '+playlist.tracks.length+' 条音轨');
  }
  const drop=dropzone('audio/*',load,true);content.prepend(drop);drop.style.marginBottom='20px';
  bar.append(openButton('添加音轨','audio/*',load,true));
  for(const[name,event]of[['播放','play'],['暂停','pause'],['停止','stop'],['放大','zoomin'],['缩小','zoomout']])bar.append(action(name,()=>emitter.emit(event)));
  bar.append(action('选择片段',()=>emitter.emit('statechange','select')),action('移动音轨',()=>emitter.emit('statechange','shift')),action('裁剪选区',()=>emitter.emit('trim')),action('淡入',()=>emitter.emit('statechange','fadein')),action('淡出',()=>emitter.emit('statechange','fadeout')));
  emitter.on('audiorenderingfinished',(type,data)=>{if(type==='wav'){download(data,'混音.wav','audio/wav');note('混音已导出');}});
  bar.append(action('导出混音 WAV',async()=>{if(!playlist.tracks.length)throw Error('请先添加音轨');emitter.emit('startaudiorendering','wav');},{primary:true}));
  let timer;const snapshot=()=>{clearTimeout(timer);timer=setTimeout(()=>void save({tracks:playlist.getInfo().map(({effects,...info})=>info)}),500);};
  for(const event of ['shift','volumechange','stereopan','fadein','fadeout','trim','mute','solo'])emitter.on(event,snapshot);
  const files=await restoreFiles();if(files.length)await load(files,true);
  window.dasbPlaylist={playlist,emitter};
}
