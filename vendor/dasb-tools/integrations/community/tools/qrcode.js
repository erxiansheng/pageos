import QRCodeStyling from 'qr-code-styling';
import {layout,panel,field,formFields,action,pick,save,restore,note}from'../shared';
export async function mount(){
  const state=await restore();const {bar,content}=layout('二维码设计','文字、网址、颜色与图形样式，在本机生成可导出的二维码');content.classList.add('columns');
  const settings=panel('内容与样式'),preview=panel('二维码预览');preview.classList.add('lab-result');content.append(settings,preview);
  const fields={text:field('二维码内容',{type:'textarea',value:state.text||'https://dasb.cn'}),size:field('尺寸（像素）',{type:'number',value:state.size||360}),color:field('前景色',{type:'color',value:state.color||'#253f69'}),background:field('背景色',{type:'color',value:state.background||'#ffffff'}),dots:field('点形',{value:state.dots||'rounded',options:[['square','方形'],['dots','圆点'],['rounded','圆角'],['extra-rounded','大圆角'],['classy','风格化'],['classy-rounded','风格圆角']]}),corners:field('定位角',{value:state.corners||'extra-rounded',options:[['square','方形'],['dot','圆形'],['extra-rounded','圆角']]}),level:field('纠错级别',{value:state.level||'M',options:['L','M','Q','H']}),margin:field('边距',{type:'number',value:state.margin??16})};
  fields.text.input.style.minHeight='100px';formFields(settings,Object.values(fields));let image=state.image;
  const code=new QRCodeStyling();code.append(preview);
  function update(){
    const data=Object.fromEntries(Object.entries(fields).map(([key,field])=>[key,field.input.value]));data.image=image;
    const size=Math.max(120,Math.min(2048,Number(data.size)||360));
    code.update({type:'svg',data:data.text||' ',width:size,height:size,margin:Math.max(0,Number(data.margin)||0),image,dotsOptions:{type:data.dots,color:data.color},cornersSquareOptions:{type:data.corners,color:data.color},backgroundOptions:{color:data.background},qrOptions:{errorCorrectionLevel:data.level},imageOptions:{crossOrigin:'anonymous',margin:6,hideBackgroundDots:true,imageSize:.32}});
    void save(data);
  }
  for(const field of Object.values(fields))field.input.oninput=update;
  bar.append(action('添加中心图标',async()=>{const[file]=await pick('image/png,image/jpeg,image/webp');if(!file)return;image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});update();}),action('移除图标',()=>{image=undefined;update();}));
  for(const format of ['png','svg','jpeg','webp'])bar.append(action('导出 '+format.toUpperCase(),()=>code.download({name:'二维码',extension:format}),{primary:format==='png'}));
  update();note(state.text?'已从本机恢复':'内容修改后将自动保存');
  window.dasbQRCode=code;
}
