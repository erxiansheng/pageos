import wabtFactory from 'wabt';
import {layout,panel,textArea,action,openButton,download,save,restore,note,field,restoreFiles}from'../shared';
export async function mount(){
  const wabt=await wabtFactory();const state=await restore();const {bar,content}=layout('WebAssembly 实验室','WAT 与 WASM 互转、二进制校验和反汇编，基于 WABT');
  const grid=document.createElement('div');grid.className='lab-code-grid';const input=textArea('WAT 源码',state.text||'(module\n  (func (export "add") (param i32 i32) (result i32)\n    local.get 0\n    local.get 1\n    i32.add))');
  const output=textArea('编译日志与反汇编');output.input.readOnly=true;grid.append(input.wrap,output.wrap);content.append(grid);let binary;
  const features={exceptions:true,mutable_globals:true,sat_float_to_int:true,sign_extension:true,simd:true,threads:true,multi_value:true,tail_call:true,bulk_memory:true,reference_types:true};
  function compile(){let module;try{module=wabt.parseWat('document.wat',input.input.value,features);module.resolveNames();module.validate(features);const result=module.toBinary({log:true,write_debug_names:true});binary=result.buffer;output.input.value=result.log;note('编译完成 · '+binary.length.toLocaleString()+' 字节');return binary;}finally{module?.destroy();}}
  async function load(files){const file=files[0];if(/\.wasm$/i.test(file.name)){const bytes=new Uint8Array(await file.arrayBuffer());let module;try{module=wabt.readWasm(bytes,{readDebugNames:true,...features});module.generateNames();module.applyNames();input.input.value=module.toText({foldExprs:false,inlineExport:false});binary=bytes;output.input.value='已反汇编 '+file.name+'\n浏览器校验：'+(WebAssembly.validate(bytes)?'通过':'当前浏览器不支持此模块或模块无效');}finally{module?.destroy();}}else input.input.value=await file.text();await save({text:input.input.value});}
  bar.append(openButton('打开 WAT / WASM','.wat,.wasm',load),action('编译并校验',compile,{primary:true}),action('导出 WASM',()=>download(compile(),'module.wasm','application/wasm')),action('导出 WAT',()=>download(input.input.value,'module.wat','text/plain')));
  input.input.oninput=()=>void save({text:input.input.value});
  const help=document.createElement('p');help.className='lab-help';help.textContent='编译不会执行模块。SIMD、线程等扩展能否运行，取决于当前浏览器支持。';content.append(help);
  window.dasbWabt={compile,source:input.input,output:output.input};
}
