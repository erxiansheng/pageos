import {ID3Writer}from'browser-id3-writer';
import {parseBlob}from'music-metadata';
import {layout,panel,field,formFields,action,openButton,dropzone,download,restoreFiles,save,restore,note,pick,cacheFiles}from'../shared';
export async function mount(){
  const state=await restore();const {bar,content}=layout('音乐标签与封面','查看音频信息，编辑 MP3 的 ID3 标签和封面');content.classList.add('columns');const form=panel('标签信息'),info=panel('文件与技术信息');content.append(form,info);
  const fields={title:field('歌名',{value:state.title||''}),artist:field('艺术家',{value:state.artist||''}),album:field('专辑',{value:state.album||''}),year:field('年份',{value:state.year||''}),genre:field('流派',{value:state.genre||''}),track:field('音轨编号',{value:state.track||''})};formFields(form,Object.values(fields));let file,cover=state.cover;
  const image=document.createElement('img');image.className='lab-image-preview';image.alt='专辑封面';info.append(image);const details=document.createElement('pre');details.className='lab-output';info.append(details);
  async function coverPreview(){if(cover){image.src=URL.createObjectURL(cover);image.hidden=false;}else image.hidden=true;}
  const current=()=>({...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.input.value])),cover});
  for(const value of Object.values(fields))value.input.oninput=()=>void save(current());
  async function load(files,restoring=false){file=files[0];const meta=await parseBlob(file);details.textContent=JSON.stringify({文件:file.name,大小:file.size,格式:meta.format.container,编码:meta.format.codec,时长:meta.format.duration,采样率:meta.format.sampleRate,声道:meta.format.numberOfChannels,码率:meta.format.bitrate},null,2);
    if(!restoring){const common=meta.common;const values={title:common.title,artist:common.artist,album:common.album,year:common.year,genre:common.genre?.join(', '),track:common.track?.no};for(const[k,value]of Object.entries(values))fields[k].input.value=value??'';const pic=common.picture?.[0];cover=pic?new Blob([pic.data],{type:pic.format}):undefined;await save(current());}await coverPreview();note(file.name);}
  const drop=dropzone('audio/*',files=>load(files));content.prepend(drop);drop.style.gridColumn='1 / -1';
  bar.append(openButton('打开音乐','audio/*',files=>load(files)),action('选择封面',async()=>{const[picture]=await pick('image/png,image/jpeg');if(!picture)return;cover=picture;await coverPreview();await save(current());}),action('移除封面',async()=>{cover=undefined;await coverPreview();await save(current());}),action('导出 MP3',async()=>{
    if(!file)throw Error('请先打开 MP3 文件');if(!/\.mp3$/i.test(file.name))throw Error('此工具的标签写入支持 MP3，其他格式可查看技术信息');
    const writer=new ID3Writer(await file.arrayBuffer());writer.setFrame('TIT2',fields.title.input.value).setFrame('TPE1',[fields.artist.input.value]).setFrame('TALB',fields.album.input.value);
    if(fields.year.input.value)writer.setFrame('TYER',Number(fields.year.input.value));if(fields.genre.input.value)writer.setFrame('TCON',fields.genre.input.value.split(','));if(fields.track.input.value)writer.setFrame('TRCK',fields.track.input.value);
    if(cover)writer.setFrame('APIC',{type:3,data:new Uint8Array(await cover.arrayBuffer()),description:'Cover'});
    writer.addTag();download(writer.getBlob(),file.name,'audio/mpeg');note('已导出修改后的 MP3');
  },{primary:true}));
  const files=await restoreFiles();if(files.length)await load(files,true);else await coverPreview();
}
