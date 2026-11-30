import { db, save, type Doc } from "../src/store";
import DOMPurify from "dompurify";
import { launchEditor } from "../output/upstream-pdf/src/js/logic/edit-pdf-text-page";
import { dasbSnapshot, dasbRestoreDraft } from "../output/upstream-pdf/src/js/editcore/app.js";

let record: Doc | undefined, restoring = false, busy = false, pending: ReturnType<typeof setTimeout>;
let generation = 0, savedGeneration = 0, rerun = false;
const channel = new BroadcastChannel("dasb-documents");
const status = document.createElement("button");
status.dataset.dasbUi='';
status.textContent = "返回办公站";
status.style.cssText = "position:fixed;right:12px;bottom:9px;z-index:99999;border:1px solid #465269;border-radius:6px;background:#202633;color:#fff;font:12px system-ui;padding:6px 10px;cursor:pointer";
document.body.append(status);
const sourceLink=document.createElement('a');sourceLink.href='/source.html';sourceLink.target='_blank';sourceLink.textContent='开源许可';
sourceLink.style.cssText='position:fixed;right:190px;bottom:15px;z-index:99999;font:11px system-ui;color:#8c9bb2';document.body.append(sourceLink);
sourceLink.dataset.dasbUi='';
async function persist() {
  clearTimeout(pending);
  if (restoring || !record) return;
  if (busy) { rerun = true; return; }
  busy = true;
  const startedGeneration = generation;
  try {
    const snapshot = await dasbSnapshot();
    if (!snapshot) return;
    const previous = record;
    record = await db.transaction("rw", db.docs, db.assets, db.revisions, async () => {
      const original = await db.assets.get(previous.id);
      const content = JSON.stringify({ engine: "bentopdf", version: 1, draft: snapshot.draft });
      const next = await save(previous, content);
      await db.assets.put({ ...(original || { documentId: previous.id, name: snapshot.name, blob: snapshot.blob }), editedBlob: snapshot.blob, editedName: snapshot.name, pending: false });
      return next;
    });
    history.replaceState(null, "", "?id=" + record.id);
    channel.postMessage(record.id);
    savedGeneration = startedGeneration;
    status.textContent = generation === startedGeneration ? "已存本机 · 返回办公站" : "正在保存…";
  } catch(error) { status.textContent = "保存失败，请先下载 PDF"; throw error; }
  finally { busy = false; if (rerun || generation !== startedGeneration) { rerun = false; pending = setTimeout(() => void persist().catch(console.error), 300); } }
}
function schedule() {
  if (restoring) return;
  generation++;
  clearTimeout(pending);
  status.textContent = "正在保存…";
  pending = setTimeout(() => { void persist().catch(console.error); }, 700);
}
status.onclick = async () => { try { await persist(); if (!busy) location.href = "/"; } catch {} };
window.addEventListener("dasb:pdf-open", (event) => {
  if (restoring) return;
  const file = (event as CustomEvent<File>).detail;
  record = { id: crypto.randomUUID(), kind: "pdf", title: file.name, content: "", revision: 0, updatedAt: Date.now() };
  void db.assets.put({ documentId: record.id, blob: file, name: file.name, pending: true }).then(schedule);
  document.body.dataset.ready = "true";
});
for (const event of ["input", "pointerup", "keyup"]) document.addEventListener(event, schedule);
document.addEventListener("visibilitychange", () => { if (document.hidden) void persist().catch(console.error); });
window.addEventListener('beforeunload', event => { if (busy || generation !== savedGeneration) { event.preventDefault(); event.returnValue = ''; } });
const requestedId = new URLSearchParams(location.search).get("id");
if (requestedId) {
  restoring = true;
  let restored = false;
  try {
    record = await db.docs.get(requestedId);
    if (!record || record.deletedAt || record.kind !== "pdf") throw new Error("找不到这份 PDF");
    const asset = await db.assets.get(record.id);
    if (!asset) throw new Error("找不到这份 PDF 的文件数据");
    const blob = asset.editedBlob || asset.blob;
    await launchEditor(new File([blob], asset.editedName || asset.name, { type: "application/pdf" }));
    if (record.content) {
      const content = JSON.parse(record.content);
      if (content.draft) await dasbRestoreDraft({ ...content.draft, html: DOMPurify.sanitize(content.draft.html) });
    }
    document.body.dataset.ready = "true";
    restored = true;
  } catch(error) { status.textContent = "打开失败，原文件已保留"; console.error(error); }
  finally { restoring = false; if (restored) schedule(); }
}
