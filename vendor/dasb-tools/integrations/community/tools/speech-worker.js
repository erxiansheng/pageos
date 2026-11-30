import {pipeline,env}from'@huggingface/transformers';
env.useBrowserCache=false;
env.allowLocalModels=true;
env.allowRemoteModels=false;
// Transformers treats HTTP URLs as remote during its component metadata probe.
env.localModelPath='/community/models/';
env.backends.onnx.wasm.wasmPaths=location.origin+'/community/assets/onnx/';
env.backends.onnx.wasm.numThreads=2;
let recognizer,summarizer;
self.onmessage=async({data})=>{
  const report=value=>self.postMessage({id:data.id,progress:value});
  try{
    if(data.task==='transcribe'){
      recognizer ||= await pipeline('automatic-speech-recognition','onnx-community/whisper-tiny',{device:'wasm',dtype:'q8',progress_callback:report});
      self.postMessage({id:data.id,phase:'正在识别语音…'});
      const result=await recognizer(data.audio,{language:data.language==='auto'?undefined:data.language,task:'transcribe',return_timestamps:true,chunk_length_s:30,stride_length_s:5});
      self.postMessage({id:data.id,result});
    }else{
      summarizer ||= await pipeline('text-generation','onnx-community/Qwen2.5-0.5B-Instruct',{device:'wasm',dtype:'q4',progress_callback:report});
      self.postMessage({id:data.id,phase:'正在整理摘要…'});
      const result=await summarizer([{role:'system',content:'Summarize only the provided source text. Use the same language as the source. Preserve its meaning and names. Do not add opinions, facts or action items absent from the source. For a short source, give one short sentence.'},{role:'user',content:'Source text:\n'+data.text+'\n\nFaithful summary:'}],{max_new_tokens:220,do_sample:false,return_full_text:false});
      const generated=result[0].generated_text;
      self.postMessage({id:data.id,result:typeof generated==='string'?generated:generated.at(-1)?.content||''});
    }
  }catch(error){self.postMessage({id:data.id,error:error.message});}
};
