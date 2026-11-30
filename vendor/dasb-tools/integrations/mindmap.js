import { db, save } from '../src/store.ts';
import xmind from 'simple-mind-map/src/parse/xmind';
import { inspectOfficeZip, validateProjectModel } from '../src/file-safety.ts';
import './mindmap.css';
import mapI18n from '../vendor/mindmap/src/i18n.js';
window.addEventListener('dasb:language',()=>{mapI18n.locale=window.dasbLanguage==='en'?'en':'zh';});

const id = new URLSearchParams(location.search).get('id');
let record = id ? await db.docs.get(id) : undefined;
if (id && (!record || record.deletedAt || record.kind !== 'mindmap')) throw new Error('此浏览器中找不到这份导图');
record ||= { id: crypto.randomUUID(), kind: 'mindmap', title: '未命名思维导图', content: '', revision: 0, updatedAt: Date.now() };
let data = record.content ? JSON.parse(record.content) : {
  root: { data: { text: '中心主题', fillColor: '#101014', color: '#ffffff', fontSize: 28 }, children: [
    ['分支主题 1','#ff636c'],['分支主题 2','#ff9b64'],['分支主题 3','#92d2b5'],['分支主题 4','#7bdcd4']
  ].map(([text, fillColor]) => ({ data: { text, fillColor, lineColor:fillColor, borderWidth:0, borderRadius:8, color: '#101014', fontSize: 18 }, children: [] })) },
  layout: 'logicalStructure', theme: { template: 'default', config: { backgroundColor: '#ffffff', lineStyle:'curve', lineWidth:2, rootLineStartPositionKeepSameInCurve:true, root:{borderRadius:8}, second:{borderRadius:8} } },
};
const original = await db.assets.get(record.id);
if (original?.pending) {
  const file = new File([original.blob], original.name);
  if (/\.xmind$/i.test(file.name)) {
    await inspectOfficeZip(file);
    data.root = await xmind.parseXmindFile(file);
  } else {
    const value = JSON.parse(await file.text());
    data = value.format === 'dasb-project' ? JSON.parse(value.content) : value;
  }
}
validateProjectModel(data);
let config = {}, pending, tail = Promise.resolve(), failed = false, queued = 0;
const channel = new BroadcastChannel('dasb-documents');
const status = document.createElement('span');
const title = document.createElement('input');
title.value = record.title; title.setAttribute('aria-label','文档名称');
const bar = document.createElement('div'); bar.className = 'dasb-map-file';
bar.innerHTML = '<a href="/" aria-label="返回首页"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-8h6v8"/></svg></a>';
bar.append(title, status); document.body.append(bar);
function persist() {
  clearTimeout(pending); pending = null;
  if (window.dasbMindMap?.renderer?.root) data = window.dasbMindMap.getData(true);
  const snapshot = JSON.stringify(data);
  queued++; status.textContent='正在保存…';
  tail = tail.then(async () => {
    try {
      record = await save({ ...record, title: title.value || '未命名思维导图' }, snapshot);
      if (original?.pending) await db.assets.update(record.id, { pending: false });
      failed = false;
      history.replaceState(null, '', '?id=' + record.id + location.hash);
      channel.postMessage(record.id);
    } catch(error) { failed = true; status.textContent = '保存失败，请先导出'; throw error; }
  }).catch(error => { console.error(error); }).finally(() => { queued--; if (!queued && !failed) status.textContent='已保存到本机'; });
  return tail;
}
function schedule() { clearTimeout(pending); status.textContent='正在保存…'; pending=setTimeout(persist,500); }
window.takeOverApp = true;
window.takeOverAppMethods = {
  getMindMapData: () => data,
  saveMindMapData: next => { data = next; schedule(); },
  getMindMapConfig: () => config,
  saveMindMapConfig: next => { config = next; localStorage.setItem('dasb-map-config', JSON.stringify(next)); },
  getLanguage: () => window.dasbLanguage==='en'?'en':'zh',
  saveLanguage: lang => localStorage.setItem('dasb-map-language',lang),
  getLocalConfig: () => ({...JSON.parse(localStorage.getItem('dasb-map-local-config') || '{}'),enableAi:false}),
  saveLocalConfig: next => localStorage.setItem('dasb-map-local-config',JSON.stringify(next)),
};
try { config = JSON.parse(localStorage.getItem('dasb-map-config') || '{}'); } catch {}
await import('../vendor/mindmap/src/main.js');
window.$bus.$on('app_inited', map => {
  window.dasbMindMap = map;
  document.body.dataset.ready = 'true';
  void persist();
});
window.initApp();
title.addEventListener('change', schedule);
bar.querySelector('a').onclick = async event => { event.preventDefault(); await persist(); if (!failed) location.href='/'; };
window.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase()==='s') { event.preventDefault(); data=window.dasbMindMap?.getData(true)||data; void persist(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && pending) void persist(); });
window.addEventListener('beforeunload', event => { if (pending || queued || failed) { event.preventDefault(); event.returnValue=''; } });
