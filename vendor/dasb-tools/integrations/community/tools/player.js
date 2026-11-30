import videojs from 'video.js';
import 'video.js/dist/video-js.css';
import {parseSync,stringifySync}from'subtitle';
import {layout,panel,action,openButton,dropzone,restoreFiles,note,save,restore,pick}from'../shared';
export async function mount(){
  const state=await restore();let subtitle=state.subtitle;
  const {bar,content}=layout('本地影音播放器','打开本地视频或音频，加载字幕并调节播放速度');
  const stage=panel();stage.style.padding='0';stage.style.overflow='hidden';const video=document.createElement('video');video.className='video-js vjs-big-play-centered';video.controls=true;video.playsInline=true;stage.append(video);content.append(stage);
  const player=videojs(video,{controls:true,fluid:true,preload:'metadata',playbackRates:[.25,.5,.75,1,1.25,1.5,2,3]});let url,trackURL;
  async function load(files){const file=files[0];if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(file);player.src({src:url,type:file.type||undefined});note(file.name);}
  const drop=dropzone('video/*,audio/*',async files=>{await load(files);drop.hidden=true;});content.prepend(drop);
  async function loadSubtitle(file){
    let text=await file.text();if(!text.trimStart().startsWith('WEBVTT'))text=stringifySync(parseSync(text),{format:'WebVTT'});
    if(trackURL)URL.revokeObjectURL(trackURL);trackURL=URL.createObjectURL(new Blob([text],{type:'text/vtt'}));
    for(const track of Array.from(player.remoteTextTracks()))player.removeRemoteTextTrack(track);
    player.addRemoteTextTrack({kind:'subtitles',src:trackURL,srclang:'zh',label:file.name,default:true},false);
  }
  bar.append(openButton('打开影音','video/*,audio/*',async files=>{await load(files);drop.hidden=true;}),action('加载字幕',async()=>{const[file]=await pick('.vtt,.srt');if(!file)return;subtitle=file;await loadSubtitle(file);await save({subtitle});}),action('循环播放',()=>{player.loop(!player.loop());note(player.loop()?'循环播放已开启':'循环播放已关闭');}));
  player.on('error',()=>note('此文件的封装或编码不受当前浏览器支持，可先用转换工坊转换',true));
  const files=await restoreFiles();if(files.some(f=>f.type.startsWith('video/')||f.type.startsWith('audio/'))){await load(files.filter(f=>f.type.startsWith('video/')||f.type.startsWith('audio/')));drop.hidden=true;}
  if(subtitle)await loadSubtitle(subtitle);
  window.dasbVideoPlayer=player;
}
