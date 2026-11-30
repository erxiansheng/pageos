import '../vendor/pikado/src/main.js';
import { app } from '../vendor/pikado/src/core/app.js';
import { openFile } from '../vendor/pikado/src/io/open.js';
import { savePKD } from '../vendor/pikado/src/io/pkd.js';
import { flushAll, saveDocNow, isKept } from '../vendor/pikado/src/io/session.js';
import { db, save } from '../src/store.ts';

const requestedId = new URLSearchParams(location.search).get('id');
const mappings = new WeakMap();
const timers = new Map();
const channel = new BroadcastChannel('dasb-documents');
let requested, importing = false, tail = Promise.resolve();
const status = document.createElement('span');
status.style.cssText = 'margin-left:auto;padding:0 10px;font-size:11px;color:#cbd5e1;white-space:nowrap';
status.setAttribute('role', 'status');
status.textContent = '文件保存在此浏览器';

async function persist(doc) {
  let record = mappings.get(doc);
  if (!record) {
    record = { id: crypto.randomUUID(), kind: 'image', title: doc.name, content: '', revision: 0, updatedAt: Date.now() };
    mappings.set(doc, record);
  }
  const blob = await savePKD(doc);
  const content = JSON.stringify({ engine: 'pikado', version: 1, storeId: doc._storeId || doc.id });
  // Asset and catalogue revision commit atomically: never point at absent bytes.
  const next = await db.transaction('rw', db.docs, db.assets, db.revisions, async () => {
    const next = await save({ ...record, title: doc.name }, content);
    const original = await db.assets.get(record.id);
    await db.assets.put({ ...(original || { documentId: record.id, name: doc.name + '.pkd', blob }), editedBlob: blob, editedName: doc.name + '.pkd', pending: false });
    return next;
  });
  mappings.set(doc, next);
  status.textContent = '已保存到本机 · ' + new Date().toLocaleTimeString();
  if (app.activeDoc === doc) history.replaceState(null, '', '?id=' + next.id);
  channel.postMessage(next.id);
}
function queueSave(doc) {
  if (!doc || importing) return;
  clearTimeout(timers.get(doc));
  status.textContent = '正在保存…';
  timers.set(doc, setTimeout(() => {
    timers.delete(doc);
    tail = tail.then(() => persist(doc)).catch(error => {
      status.textContent = '本机保存失败，请使用文件菜单导出';
      app.toast(error.message, 'error');
    });
  }, 800));
}
async function flush() {
  for (const [doc, timer] of timers) {
    clearTimeout(timer);
    tail = tail.then(() => persist(doc));
  }
  timers.clear();
  await tail;
  await flushAll();
}
async function boot() {
    window.dasbBeforeLanguageChange=async()=>{await flush();if(app.docs.some(doc=>!isKept(doc)))throw Error('Local recovery save failed');};
    window.addEventListener('dasb:language',()=>location.reload());
  const menubar = document.getElementById('menubar');
  const home = document.createElement('button');
  home.title = '返回大聪明办公站';
  home.setAttribute('aria-label', home.title);
  home.style.cssText = 'background:none;border:0;color:inherit;cursor:pointer;padding:4px 8px;display:flex;align-items:center';
  home.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-8h6v8"/></svg>';
  home.onclick = async () => { try { await flush(); location.href = '/'; } catch (error) { app.toast(error.message, 'error'); } };
  menubar.prepend(home);
  menubar.append(status);
  requested = requestedId ? await db.docs.get(requestedId) : undefined;
  if (requestedId && (!requested || requested.deletedAt || requested.kind !== 'image')) {
    status.textContent = '文件不存在或已移至回收站';
    return;
  }
  if (requested) {
    const asset = await db.assets.get(requested.id);
    if (asset) {
      importing = true;
      try {
        const bytes = asset.editedBlob || asset.blob;
        const doc = await openFile(new File([bytes], asset.editedName || asset.name, { type: bytes.type }));
        if (!doc) throw new Error('无法打开这份图像文件');
        mappings.set(doc, requested);
        await saveDocNow(doc, { force: true });
        await persist(doc);
      } catch (error) { status.textContent = '打开失败，原文件已保留'; app.toast(error.message, 'error'); }
      finally { importing = false; }
    }
  }
  for (const event of ['doc-added', 'doc-change', 'doc-structure', 'doc-resize', 'history-change']) app.on(event, queueSave);
  app.on('active-doc', doc => {
    const record = doc && mappings.get(doc);
    if (record) history.replaceState(null, '', '?id=' + record.id);
  });
  // The upstream Ctrl+S keeps its native file-saving behavior; flush recovery too.
  window.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') void flush().catch(error => app.toast(error.message, 'error')); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flush().catch(() => {}); });
  window.addEventListener('beforeunload', event => {
    if (timers.size || app.docs.some(doc => doc.dirty && !isKept(doc))) { event.preventDefault(); event.returnValue = ''; }
  });
  document.body.dataset.ready = 'true';
}
if (app.ready) void boot(); else app.on('ready', () => { void boot(); });
