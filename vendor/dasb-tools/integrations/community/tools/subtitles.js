import {parseSync,stringifySync}from'subtitle';
import {layout,panel,field,action,openButton,download,save,restore,note}from'../shared';
export async function mount(){
  const state=await restore();let cues=state.cues||[];const {bar,content}=layout('字幕校对','编辑字幕文字和时间，批量调整时差，导出 SRT 或 WebVTT');
  const shift=field('整体偏移（秒）',{type:'number',value:0});shift.wrap.style.margin='0';shift.input.step='.1';bar.append(shift.wrap);
  const stage=panel();content.append(stage);let table;
  function commit(){return save({cues});}
  function render(){stage.replaceChildren();table=document.createElement('table');table.className='lab-table';table.innerHTML='<thead><tr><th>#</th><th class="time">开始（秒）</th><th class="time">结束（秒）</th><th>字幕文本</th><th></th></tr></thead><tbody></tbody>';const body=table.querySelector('tbody');
    cues.forEach((cue,index)=>{const row=document.createElement('tr'),num=document.createElement('td');num.textContent=index+1;row.append(num);
      for(const key of ['start','end','text']){const cell=document.createElement('td'),input=document.createElement(key==='text'?'textarea':'input');if(key!=='text'){input.type='number';input.step='.001';input.min='0';input.value=cue[key]/1000;}else input.value=cue.text;input.setAttribute('aria-label',`第 ${index+1} 条${key==='text'?'字幕':key==='start'?'开始时间':'结束时间'}`);input.oninput=()=>{cue[key]=key==='text'?input.value:Math.round(Number(input.value)*1000);void commit();};cell.append(input);row.append(cell);}
      const remove=document.createElement('td');remove.append(action('删除',async()=>{cues.splice(index,1);render();await commit();}));row.append(remove);body.append(row);
    });stage.append(table);if(!cues.length){const empty=document.createElement('p');empty.textContent='打开 SRT / VTT 文件，或添加第一条字幕。';stage.append(empty);}}
  const valid=()=>{for(const cue of cues)if(!Number.isFinite(cue.start)||!Number.isFinite(cue.end)||cue.start<0||cue.end<=cue.start)throw Error('每条字幕的结束时间必须晚于开始时间');return cues.map(data=>({type:'cue',data}));};
  bar.prepend(openButton('打开字幕','.srt,.vtt',async files=>{const nodes=parseSync(await files[0].text());cues=nodes.filter(node=>node.type==='cue').map(node=>node.data);render();await commit();}));
  bar.append(action('应用偏移',async()=>{const ms=Math.round(Number(shift.input.value)*1000);if(!Number.isFinite(ms))throw Error('请输入有效秒数');cues=cues.map(c=>({...c,start:Math.max(0,c.start+ms),end:Math.max(1,c.end+ms)}));render();await commit();}),action('添加字幕',async()=>{const start=cues.at(-1)?.end||0;cues.push({start,end:start+2000,text:''});render();await commit();}));
  for(const format of ['SRT','WebVTT'])bar.append(action('导出 '+format,()=>download(stringifySync(valid(),{format}),format==='SRT'?'字幕.srt':'字幕.vtt','text/plain'),{primary:format==='SRT'}));
  render();window.dasbSubtitles={get:()=>cues,set:async value=>{cues=value;render();await commit();},export:format=>stringifySync(valid(),{format})};
}
