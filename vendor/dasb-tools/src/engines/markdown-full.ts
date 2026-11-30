import Vditor from "vditor";
import "vditor/dist/index.css";
import DOMPurify from "dompurify";
import { download } from "../store";
import type { Mount } from "./shared";
import {language} from '../locale';
import { EditorState, Transaction } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { smartEnter } from '../markdown-tools';

export const mount: Mount = async ({ host, content, changed, notice }) => {
  host.classList.add("full-markdown");
  const target = document.createElement("div");
  host.append(target);
  const captions=document.createElement('div');captions.className='md-pane-captions';captions.innerHTML='<span>Markdown <small>编辑</small></span><span>实时预览 <small>拖入 MD 文件即可打开</small></span>';
  let editor!: Vditor;
  const stats=document.createElement('span');stats.className='dasb-md-stats';
  const updateStats=()=>{const value=editor?.getValue()??content;stats.textContent=`字数 ${value.replace(/\s/g,'').length} · 字符 ${value.length} · 行 ${value.split('\n').length}`;};
  await new Promise<void>((resolve) => {
    editor = new Vditor(target, {
      cdn: location.origin + "/vendor/vditor",
      lang: language()==='en'?'en_US':'zh_CN', mode: "sv", height: "100%", value: content,
      placeholder: '写下你的想法，或拖入本地 Markdown 文件…',
      cache: { enable: false },
      counter: { enable: false },
      outline: { enable: true, position: "left" },
      toolbar: ["headings", "bold", "italic", "strike", "link", "|", "list", "ordered-list", "check", "outdent", "indent", "|", "quote", "line", "code", "inline-code", "table", "upload", "|", "undo", "redo", "|", "edit-mode", "both", "preview", "outline", "fullscreen"],
      toolbarConfig: { pin: true },
      preview: {
        mode: "both", actions: [],
        hljs: { enable: true, lineNumber: true },
        math: { engine: "KaTeX" },
        markdown: { autoSpace: true, toc: true, footnotes: true },
        transform: (html) => DOMPurify.sanitize(html),
      },
      upload: {
        accept: "image/png,image/jpeg,image/webp", multiple: true,
        handler: async (files) => {
          for (const file of files) {
            if (!/^image\/(png|jpeg|webp)$/.test(file.type)) continue;
            const data = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result));
              reader.onerror = () => reject(reader.error);
              reader.readAsDataURL(file);
            });
            editor.insertValue(`![${file.name.replace(/[\[\]]/g, "")}](<${data}>)`);
          }
          return null;
        },
      },
      input: () => { updateStats(); changed(); },
      after: () => resolve(),
    });
  });
  target.querySelector('.vditor-toolbar')?.append(stats);updateStats();
  target.querySelector('.vditor-content')?.before(captions);
  // Source mode uses a textarea. Reuse CodeMirror's Markdown command for
  // syntax-aware list continuation, then let Vditor own the actual edit/undo.
  target.addEventListener('keydown', event=>{
    const area=event.target;
    if(!(area instanceof HTMLTextAreaElement)||!area.classList.contains('vditor-sv')||event.key!=='Enter'||event.isComposing||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey)return;
    const state=EditorState.create({doc:area.value,selection:{anchor:area.selectionStart,head:area.selectionEnd},extensions:[markdown()]});
    let transaction:Transaction|undefined;
    if(!smartEnter({state,composing:false,dispatch:(...args:any[])=>{transaction=args[0] instanceof Transaction?args[0]:state.update(...args);}})||!transaction)return;
    event.preventDefault();event.stopImmediatePropagation();
    const edits:{from:number;to:number;insert:string}[]=[];
    transaction.changes.iterChanges((from,to,_a,_b,insert)=>edits.push({from,to,insert:insert.toString()}));
    for(const edit of edits.reverse()){area.setSelectionRange(edit.from,edit.to);editor.insertValue(edit.insert);}
    const selection=transaction.state.selection.main;area.setSelectionRange(selection.from,selection.to);updateStats();changed();
  },true);
  return {
    serialize: () => editor.getValue(),
    importFile: async (file) => { editor.setValue(await file.text()); updateStats(); changed(); },
    exportFile: async (name, format) => {
      if (format === "html") download(editor.getHTML(), name.replace(/\.[^.]+$/, "") + ".html", "text/html;charset=utf-8");
      else download(editor.getValue(), /\.md$/i.test(name) ? name : name + ".md");
    },
    command: (name) => {
      const action = name === "undo" || name === "redo" ? name : name === "source" ? "edit-mode" : name === "split" ? "both" : name === "reading" ? "preview" : "";
      if (action) target.querySelector<HTMLElement>(`[data-type="${action}"]`)?.click();
      else notice("请使用编辑器工具栏选择操作");
    },
    shortcuts: "Ctrl/Cmd+B 加粗 · I 斜体 · K 链接 · Shift+S 删除线 · Shift+7 有序列表 · Shift+8 无序列表 · Enter 延续列表 · Tab/Shift+Tab 缩进 · Ctrl/Cmd+Z 撤销 · Ctrl/Cmd+S 保存；其余快捷键见工具栏悬停提示。",
    dispose: () => editor.destroy(),
  };
};
