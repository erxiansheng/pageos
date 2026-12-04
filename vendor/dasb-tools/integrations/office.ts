import { requireEditorApi } from "../output/upstream-office/lib/agent-plugin/editor-bridge";
import { writeExcelCellText, writeExcelCellValue } from "../output/upstream-office/lib/agent-plugin/excel-cell-write";
import { cellPosition, normalizeFormula, validateCells, type CellResult } from "./assistant-sheet-contract";
import { db, save, type Doc } from "../src/store";
import { openLocalFile } from "../output/upstream-office/lib/document";
import { requestSaveDocument } from "../output/upstream-office/lib/onlyoffice/save-stream";
import { getDocmentObj } from "../output/upstream-office/packages/shared/dist/store.js";
import { getLastEditAt } from "../output/upstream-office/lib/unsaved-guard";
import { getActiveDocumentId } from "../output/upstream-office/lib/history/autosave";

const params = new URLSearchParams(location.search);
const inPageOS = params.get('pageos') === '1' && window.parent !== window;
const notifyPageOS = (message: object) => {
  if (inPageOS) window.parent.postMessage(message, location.origin);
};
const pageosFile = inPageOS && params.has('pageosFile') ? new Promise<File>(resolve => {
  const receive = (event: MessageEvent) => {
    if (event.origin !== location.origin || event.source !== window.parent ||
      event.data?.type !== 'pageos:office-open' || !(event.data.file instanceof File)) return;
    window.removeEventListener('message', receive);
    resolve(event.data.file);
  };
  window.addEventListener('message', receive);
  notifyPageOS({ type: 'pageos:office-load' });
}) : null;
window.dasbBeforeLanguageChange=async()=>{const deadline=Date.now()+45000;while(busy){if(Date.now()>deadline)throw Error('Save is still running');await new Promise(resolve=>setTimeout(resolve,100));}await cache();if(failedEdit>=0)throw Error('Save failed');};
window.addEventListener('dasb:language',()=>location.reload());
function showOpenError(message:string){if(!ready)window.dispatchEvent(new CustomEvent('dasb:opening-error',{detail:message}));}
window.addEventListener('error',()=>showOpenError('编辑组件加载失败，请重新加载；也可以在系统浏览器中打开此地址。'));
window.addEventListener('unhandledrejection',()=>showOpenError('文档未能加载，请重新加载。已保存的本地文件仍会保留。'));
setTimeout(()=>showOpenError('加载时间较长，请尝试重新加载，或在系统浏览器中打开此地址。'),45000);
let record: Doc | undefined;
let nativeId: string | null = null;
let busy = false, restoring = false, lastEdit = -1, failedEdit = -1, ready = false;
const channel = new BroadcastChannel("dasb-documents");
const pill = document.createElement("button");
pill.dataset.dasbUi='';
pill.textContent = inPageOS ? "保存到本机" : "返回办公站";
pill.title = "保存到本机并返回办公站";
pill.style.cssText = "position:fixed;right:12px;bottom:8px;z-index:100000;border:1px solid #d5dee9;border-radius:6px;background:#fff;color:#334155;font:12px system-ui;padding:5px 10px;cursor:pointer";
document.body.append(pill);
const sourceLink = document.createElement('a');
sourceLink.dataset.dasbUi='';
sourceLink.href='/source.html';sourceLink.target='_blank';sourceLink.textContent='开源许可';
sourceLink.style.cssText='position:fixed;right:190px;bottom:12px;z-index:100000;font:11px system-ui;color:#64748b';
document.body.append(sourceLink);
async function cache(explicit = false) {
  if (!ready || busy || restoring) return;
  busy = true;
  const edit = getLastEditAt();
  try {
    const source = getDocmentObj();
    const sourceName = source.fileName || record?.title || (params.get('dasbKind') === 'sheet' ? '未命名.xlsx' : '未命名.docx');
    const ext = sourceName.split(".").pop()?.toLowerCase() || "docx";
    const kind = ["xlsx", "xls", "csv", "ods"].includes(ext) ? "sheet" : ext === "pdf" ? "pdf" : "word";
    const targetExt = kind === "sheet" ? "XLSX" : kind === "pdf" ? "PDF" : "DOCX";
    const file = await requestSaveDocument(targetExt, { returnOriginalOnTimeout: false });
    if (!record || nativeId !== getActiveDocumentId()) {
      record = { id: crypto.randomUUID(), kind, title: sourceName, content: "", revision: 0, updatedAt: Date.now() };
      nativeId = getActiveDocumentId();
    }
    const previous = record;
    record = await db.transaction("rw", db.docs, db.assets, db.revisions, async () => {
      const original = await db.assets.get(previous.id);
      const next = await save({ ...previous, title: sourceName }, JSON.stringify({ engine: "onlyoffice", version: 1, nativeId }));
      await db.assets.put({ ...(original || { documentId: previous.id, blob: source.file || file, name: source.file?.name || file.name }), pending: false, editedBlob: file, editedName: file.name });
      return next;
    });
    const url = new URL(location.href);
    url.searchParams.set("dasbId", record.id);
    url.searchParams.delete("new");
    history.replaceState(null, "", url);
    channel.postMessage(record.id);
    notifyPageOS({ type: 'pageos:office-save', documentId: nativeId, file, explicit });
    lastEdit = edit;
    failedEdit = -1;
    pill.textContent = inPageOS ? "已存本机" : "已存本机 · 返回办公站";
    return file;
  } catch (error) {
    failedEdit = edit;
    pill.textContent = "保存失败，请先从文件菜单下载";
    console.error("Local document save failed", error);
    throw error;
  } finally { busy = false; }
}
pill.onclick = async () => { try { await cache(); if (!busy && !inPageOS) location.href = "/"; } catch {} };
const loading = (async () => {
  if (pageosFile) {
    const file = await pageosFile;
    restoring = true;
    try { await openLocalFile(file); nativeId = getActiveDocumentId(); }
    finally { restoring = false; }
    return;
  }
  const id = params.get("dasbId");
  if (!id) return;
  record = await db.docs.get(id);
  if (!record || record.deletedAt) { pill.textContent = "文件不存在 · 返回办公站"; record = undefined; return; }
  const asset = await db.assets.get(id);
  if (!asset) throw new Error("找不到文档文件，原记录已保留");
  restoring = true;
  try {
    const blob = asset.editedBlob || asset.blob;
    const savedNativeId = record.content ? JSON.parse(record.content).nativeId : undefined;
    await openLocalFile(new File([blob], asset.editedName || asset.name, { type: blob.type }), { historyId: savedNativeId });
    nativeId = getActiveDocumentId();
  } finally { restoring = false; }
})();
window.addEventListener("document:content-ready", () => {
  ready = true;
  notifyPageOS({ type: 'pageos:office-ready' });
  window.dispatchEvent(new Event('dasb:opening-ready'));
  document.body.dataset.ready = "true";
  void loading.then(() => cache()).catch(() => {});
});
if (inPageOS) window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'pageos:office-export') return;
  void (async () => {
    const deadline = Date.now() + 45_000;
    while (busy && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 150));
    if (busy || !ready || restoring) throw new Error('Office is not ready');
    await cache(true);
  })().catch(() => notifyPageOS({ type: 'pageos:office-error' }));
});
type NativeRange = {
  getValue(): string;
  getNumberValue(): number;
  getFormula(): string;
  getValueData(): { value: { type: number } } | undefined;
};
type NativeSheet = { getRange3(r1: number, c1: number, r2: number, c2: number): NativeRange };

let assistantBusy = false;
let assistantSheet: NativeSheet | undefined;
if (inPageOS && params.get('dasbKind') === 'sheet') window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'pageos:sheet-tool') return;
  const port = event.ports[0];
  if (!port) return;
  const controller = new AbortController();
  port.onmessage = message => { if (message.data === 'cancel') controller.abort(); };
  void (async () => {
    if (assistantBusy) throw new Error('已有表格操作正在执行');
    assistantBusy = true;
    try {
      await loading;
      if (!ready || restoring) throw new Error('工作表尚未就绪');
      const api = requireEditorApi();
      const workbook = api.wb as { getWorksheet(): { model: NativeSheet } } | undefined;
      const sheet = workbook?.getWorksheet().model;
      if (!sheet) throw new Error('当前窗口不是可编辑工作表');
      const cells = validateCells(event.data.cells);
      const current = () => {
        controller.signal.throwIfAborted();
        if (requireEditorApi() !== api || workbook?.getWorksheet().model !== sheet) throw new Error('工作表已切换');
      };
      const inspect = (cell: string): CellResult => {
        current();
        const [row, col] = cellPosition(cell);
        const range = sheet.getRange3(row, col, row, col);
        const type = range.getValueData()?.value.type;
        return { cell, value: String(range.getValue() ?? ''), formula: range.getFormula() ?? '',
          type, ...(type === 0 ? { number: range.getNumberValue() } : {}) };
      };
      const command = event.data.command;
      if (command === 'prepare') {
        assistantSheet = sheet;
        return { ready: true };
      }
      if (assistantSheet !== sheet) throw new Error('工作表已切换，请重新开始操作');
      if (command === 'write') {
        // Check every destination before writing so existing data is never implicitly replaced.
        const occupied = cells.map(edit => inspect(edit.cell)).find(cell => cell.value || cell.formula);
        if (occupied) throw new Error(occupied.cell + ' 已有内容，请选择空白区域');
        for (const edit of cells) {
          current();
          if (edit.kind === 'text') await writeExcelCellText(edit.cell, edit.value, controller.signal);
          else if (edit.kind === 'number') await writeExcelCellValue(edit.cell, edit.value, controller.signal);
          else await writeExcelCellValue(edit.cell, edit.value, controller.signal, () =>
            normalizeFormula(inspect(edit.cell).formula) === normalizeFormula(edit.value));
        }
        return { written: cells.length };
      }
      if (command === 'read') return { cells: cells.map(edit => inspect(edit.cell)) };
      if (command === 'save') {
        const deadline = Date.now() + 30_000;
        while (busy && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 120));
        current();
        if (busy) throw new Error('编辑器仍在保存');
        const file = await cache();
        if (!file) throw new Error('未能导出 XLSX');
        return { file };
      }
      throw new Error('未知表格操作');
    } finally { assistantBusy = false; }
  })().then(value => port.postMessage({ ok: true, ...value }), error => {
    port.postMessage({ ok: false, error: error instanceof Error ? error.message : '表格操作失败' });
  }).finally(() => port.close());
});
setInterval(() => {
  const edit = getLastEditAt();
  if (!assistantBusy && ready && edit !== lastEdit && edit !== failedEdit && Date.now() - edit > 1500) void cache().catch(() => {});
}, 1500);
document.addEventListener("visibilitychange", () => { if (document.hidden) void cache().catch(() => {}); });
