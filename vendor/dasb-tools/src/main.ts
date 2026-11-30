import { EditorView, basicSetup } from "codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { json } from "@codemirror/lang-json";
import { indentWithTab, undo, redo } from "@codemirror/commands";
import { keymap } from "@codemirror/view";
import MarkdownIt from "markdown-it";
import taskLists from "markdown-it-task-lists";
import DOMPurify from "dompurify";
import { format, applyEdits, parseTree, type ParseError } from "jsonc-parser";
import {
  createIcons,
  FolderOpen,
  Network,
  FileCode,
  FileText,
  Table,
  File as FileIcon,
  Image,
  Send,
  Braces,
  ArrowUpRight,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  House,
  Save,
  History,
  Maximize,
  Undo2,
  Redo2,
  Minimize2,
  PanelLeft,
  Columns2,
  BookOpen,
  Keyboard,
  Square,
  Files,
  Menu,
} from "lucide";
const icons = {
  FolderOpen,
  Network,
  FileCode,
  FileText,
  Table,
  File: FileIcon,
  Image,
  Send,
  Braces,
  ArrowUpRight,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  House,
  Save,
  History,
  Maximize,
  Undo2,
  Redo2,
  Minimize2,
  PanelLeft,
  Columns2,
  BookOpen,
  Keyboard,
  Square,
  Files,
  Menu,
};
import { db, save, download, type Doc } from "./store";
import "./style.css";
import "./home.css";
import { renderHome, bindToolDirectory } from "./home";
import {language} from './locale';
import { createBackup, restoreBackup } from "./backup";
import { inspectOfficeZip, validateProjectModel } from "./file-safety";
import "./engines.css";
import {
  markdownBindings,
  editMarkdown,
  wrapSelection,
} from "./markdown-tools";
import type { Engine } from "./engines/shared";
import { dataUrl } from "./engines/shared";
import { commandButton } from "./engines/ui";
const root = document.querySelector<HTMLDivElement>("#app")!;
const kind = document.body.dataset.tool || "home";
const catalog = [
  ["mindmap", "思维导图", "network", "#773cf1"],
  ["markdown", "Markdown", "file-code", "#2871ef"],
  ["word", "Word 文档", "file-text", "#3d60f4"],
  ["sheet", "Excel 表格", "table", "#07966b"],
  ["pdf", "PDF 工具", "file", "#e34465"],
  ["image", "图像编辑", "image", "#c530a8"],
  ["api", "接口请求", "send", "#c96a09"],
  ["json", "JSON 查看", "braces", "#008bbd"],
];
const active = catalog.map((t) => t[0]);
let engine: Engine | undefined;
const engineKinds = ["mindmap", "word", "sheet", "pdf", "image", "markdown", "json"];
const mdButtons = [
  ["h1", "标题1"],
  ["h2", "标题2"],
  ["h3", "标题3"],
  ["h4", "标题4"],
  ["h5", "标题5"],
  ["h6", "标题6"],
  ["bold", "加粗"],
  ["italic", "斜体"],
  ["strike", "删除线"],
  ["quote", "引用"],
  ["bullet", "无序列表"],
  ["ordered", "编号列表"],
  ["task", "任务清单"],
  ["link", "链接"],
  ["image", "本地图片"],
  ["code", "行内代码"],
  ["block", "代码块"],
  ["table", "表格"],
  ["rule", "分隔线"],
  ["toc", "目录"],
  ["html", "导出HTML"],
];
const esc = (v: string) =>
  v.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const ico = (name: string) => `<i data-lucide="${name}"></i>`;
const button = (name: string, label: string, action: string) =>
  `<button data-action="${action}" title="${label}">${ico(name)}<span>${label}</span></button>`;
const link = (d: Doc) => `/tools/${d.kind}/?id=${encodeURIComponent(d.id)}`;
function paint() {
  createIcons({ icons });
}
function note(s: string) {
  document.querySelector("#notice")!.textContent = s;
}
root.innerHTML = '<div id="notice" role="status"></div>';
let editor: EditorView | undefined;
let doc: Doc;
let queue = Promise.resolve();
let timer: ReturnType<typeof setTimeout>;
let dirty = false;
let saving = false;
let failed = false;
let initializing = false;
const channel = new BroadcastChannel("dasb-documents");
async function persist() {
  if (initializing) return;
  clearTimeout(timer);
  if ((!editor && !engine) || kind === "api") return;
  if (!dirty) {
    await queue;
    return;
  }
  const content = engine ? engine.serialize() : editor!.state.doc.toString();
  dirty = false;
  saving = true;
  note("正在保存…");
  queue = queue.then(async () => {
    try {
      doc = await save(doc, content);
      failed = false;
      channel.postMessage(doc.id);
      note(
        dirty
          ? "正在保存…"
          : `已保存到本机 · ${new Date(doc.updatedAt).toLocaleTimeString()}`,
      );
    } catch (e) {
      failed = true;
      dirty = true;
      note(`本机保存失败：${(e as Error).message} 请先导出备份。`);
    } finally {
      saving = false;
    }
  });
  await queue;
}
window.dasbBeforeLanguageChange=async()=>{if(engine||editor)dirty=true;await persist();if(failed)throw Error('Save failed');};
window.addEventListener('dasb:language',()=>{if(kind==='markdown')location.reload();});
function changed() {
  dirty = true;
  failed = false;
  if (initializing) return;
  clearTimeout(timer);
  note("正在保存…");
  timer = setTimeout(() => void persist(), 500);
  renderPreview();
}
function renderPreview() {
  if (!editor) return;
  const target = document.querySelector("#preview");
  if (!target) return;
  const text = editor.state.doc.toString();
  if (kind === "markdown") {
    const md = new MarkdownIt({ html: false, linkify: false }).use(taskLists, {
      enabled: true,
      label: true,
    });
    md.renderer.rules.image = (tokens, i) => {
      const src = String(tokens[i].attrGet("src") || "");
      return /^data:image\/(png|jpeg|webp);base64,/i.test(src)
        ? `<img src="${src}" alt="本地图片">`
        : '<span class="blocked-image">[外部图片未加载，请使用本地图片按钮]</span>';
    };
    target.innerHTML = DOMPurify.sanitize(md.render(text));
    target
      .querySelectorAll("h1,h2,h3,h4,h5,h6")
      .forEach((el, i) => (el.id = "heading-" + i));
    target
      .querySelectorAll<HTMLInputElement>("input.task-list-item-checkbox")
      .forEach((checkbox, index) =>
        checkbox.addEventListener("change", () => {
          const matches = [
            ...editor!.state.doc
              .toString()
              .matchAll(/^\s*(?:[-+*]|\d+[.)])\s+\[([ xX])\]/gm),
          ];
          const m = matches[index];
          if (m) {
            const position = m.index! + m[0].lastIndexOf("[") + 1;
            editor!.dispatch({
              changes: {
                from: position,
                to: position + 1,
                insert: checkbox.checked ? "x" : " ",
              },
            });
          }
        }),
      );
  }
  if (kind === "json") {
    const errors: ParseError[] = [];
    const tree = parseTree(text, errors, {
      allowTrailingComma: false,
      disallowComments: true,
    });
    const status = document.querySelector("#validation")!;
    status.textContent = errors.length
      ? `语法错误 · 偏移 ${errors[0].offset}`
      : "JSON 语法有效";
    target.innerHTML = "";
    if (!tree) return;
    const build = (
      node: NonNullable<typeof tree>,
      parent: Element,
      depth: number,
    ) => {
      if (depth > 80) {
        parent.append("层级过深，请使用源码查看");
        return;
      }
      const children = node.children;
      if (children) {
        const details = document.createElement("details");
        details.open = depth < 3;
        const summary = document.createElement("summary");
        summary.textContent =
          node.type === "property"
            ? String(children[0]?.value)
            : `${node.type} · ${children.length} 项`;
        details.append(summary);
        parent.append(details);
        for (const child of node.type === "property"
          ? children.slice(1)
          : children)
          build(child, details, depth + 1);
      } else {
        const line = document.createElement("div");
        line.className = "tree-value";
        line.textContent = text.slice(node.offset, node.offset + node.length);
        parent.append(line);
      }
    };
    build(tree, target, 0);
  }
}
async function portal() {
  const docs = (await db.docs.toArray())
    .filter((d) => (kind === "files" ? true : !d.deletedAt))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  root.innerHTML = renderHome({filesOnly:kind==="files",openButton:button("folder-open","打开文件","open"),backupControls:button("download","下载全部备份","backup")+button("upload","从备份恢复","restore-backup"),rows:docs.length?docs.map(d=>`<div class="file-row"><a href="${link(d)}">${esc(d.title)}</a><small>${new Date(d.updatedAt).toLocaleString()} ${d.deletedAt?"· 回收站":""}</small>${button(d.deletedAt?"rotate-ccw":"trash-2",d.deletedAt?"恢复":"删除",`${d.deletedAt?"restore":"delete"}:${d.id}`)}</div>`).join(""):'<p class="empty">还没有文件。打开本地文件，开始第一份工作。</p>'});
  bindToolDirectory(root);
  paint();
}
async function workspace() {
  if (kind === 'api' && !new URLSearchParams(location.search).has('legacy')) {
    location.replace('/api/index.html');
    return;
  }
  const t = catalog.find((t) => t[0] === kind)!;
  document.body.style.setProperty("--accent", t[3]);
  const id = new URLSearchParams(location.search).get("id");
  const existing = id ? await db.docs.get(id) : undefined;
  if (kind === "pdf" && !new URLSearchParams(location.search).has("legacy") && (!id || (existing && !existing.deletedAt && existing.kind === kind && (!existing.content || existing.content.includes('"engine":"bentopdf"'))))) {
    location.replace(`/pdf/edit-pdf-text.html${id ? `?id=${encodeURIComponent(id)}` : ""}`);
    return;
  }
  if (kind === "mindmap" && (!id || (existing && !existing.deletedAt && existing.kind === kind))) {
    location.replace(`/editors/mindmap/${id ? `?id=${encodeURIComponent(id)}` : ""}`);
    return;
  }
  if ((kind === "word" || kind === "sheet") && (!id || (existing && !existing.deletedAt && existing.kind === kind && (!existing.content || existing.content.includes('"engine":"onlyoffice"'))))) {
    location.replace(`/office/dasb-office.html?locale=${language()}&dasbKind=${kind}&${id ? `dasbId=${encodeURIComponent(id)}` : `new=${kind === "word" ? "docx" : "xlsx"}`}`);
    return;
  }
  if (kind === "image" && (!existing || !existing.content || existing.content.includes('"engine":"pikado"'))) {
    if (!id || (existing && !existing.deletedAt && existing.kind === kind)) {
      location.replace(`/editors/image/${id ? `?id=${encodeURIComponent(id)}` : ""}`);
      return;
    }
  }
  if (id && (!existing || existing.kind !== kind || existing.deletedAt)) {
    root.innerHTML =
      '<main class="portal"><h1>此浏览器中找不到这份文件</h1><p>请到本地文件恢复文档，或打开导出的备份。</p><a href="/files/">本地文件</a></main>';
    return;
  }
  doc = existing || {
    id: crypto.randomUUID(),
    kind,
    title: `未命名${t[1]}${kind === "markdown" ? ".md" : kind === "json" ? ".json" : ""}`,
    content: kind === "json" ? "{}" : "",
    revision: 0,
    updatedAt: Date.now(),
  };
  root.innerHTML = `<div class="workspace"><header><a href="/" data-action="home" title="返回首页">${ico("house")}</a><b style="color:var(--accent)">${t[1]}</b><input id="title" aria-label="文档名称" value="${esc(doc.title)}"><div id="notice" role="status">${existing ? "已从本机恢复" : "新文档"}</div><div class="actions">${button("folder-open", "打开", "open")}${button("save", "保存", "save")}${button("history", "版本", "versions")}${button("file", "原文件", "original")}${button("maximize", "全屏", "fullscreen")}${button("download", "导出", "export")}</div></header>${active.includes(kind) ? `<div class="toolbar">${kind === "api" ? "" : button("undo-2", "撤销", "undo") + button("redo-2", "重做", "redo")}${kind === "json" ? button("braces", "格式化", "format") + button("minimize-2", "压缩", "compact") + '<span id="validation"></span>' : kind === "markdown" ? button("panel-left", "源码", "source") + button("columns-2", "分屏", "split") + button("book-open", "阅读", "reading") : ""}${button("keyboard", "快捷键", "shortcuts")}</div>${kind === "api" ? `<div class="request"><select id="method" aria-label="请求方法"><option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option><option>HEAD</option><option>OPTIONS</option></select><input id="url" placeholder="https://api.example.com" aria-label="请求地址">${button("send", "发送", "send")}${button("square", "取消", "cancel")}</div><div class="request-settings"><label>请求头（JSON）<textarea id="headers">{}</textarea></label><label>请求体<textarea id="body"></textarea></label></div><pre id="response">填写目标地址后发送请求。请求信息仅在本次会话使用。</pre>` : '<div class="panes"><div id="editor"></div><article id="preview"></article></div>'}` : `<main class="pending"><h1>${t[1]}</h1><p>编辑引擎正在接入，当前页面尚不能编辑文件。</p><p>已保留完整功能与快捷键对标任务。</p><a href="/">返回首页选择可用工具</a></main>`}</div>`;
  const workspaceHeader = root.querySelector(".workspace > header")!;
  const actions = workspaceHeader.querySelector(".actions")!;
  const fileMenu = document.createElement("details");
  fileMenu.className = "file-menu";
  fileMenu.innerHTML =
    '<summary aria-label="文件菜单">' + ico("menu") + "文件</summary>";
  actions.classList.add("file-menu-panel");
  const shortcuts = root.querySelector<HTMLButtonElement>(
    '[data-action="shortcuts"]',
  );
  if (shortcuts) actions.append(shortcuts);
  const create = document.createElement("button");
  create.dataset.action = "new";
  create.innerHTML = ico("file") + "新建";
  actions.prepend(create);
  fileMenu.append(actions);
  workspaceHeader.prepend(fileMenu);
  document.addEventListener("pointerdown", (e) => {
    if (!fileMenu.contains(e.target as Node)) fileMenu.open = false;
  });
  fileMenu.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      fileMenu.open = false;
      fileMenu.querySelector("summary")?.focus();
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      fileMenu.open = true;
      const buttons = [
        ...actions.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      ];
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[
        (at + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
          buttons.length
      ]?.focus();
    }
  });
  actions.addEventListener("click", () => {
    fileMenu.open = false;
  });
  paint();
  if (engineKinds.includes(kind)) {
    initializing = true;
    const workspaceElement = document.querySelector<HTMLElement>(".workspace")!;
    workspaceElement.inert = true;
    note("正在打开编辑器…");
    const panes = document.querySelector(".panes")!;
    panes.replaceWith(
      Object.assign(document.createElement("div"), {
        id: "engine-host",
        className: "engine-host",
      }),
    );
    const engineHost = document.querySelector<HTMLElement>("#engine-host")!;
    engineHost.setAttribute("aria-busy", "true");
    document.querySelector(".toolbar")?.remove();
    const mount =
      kind === "markdown"
        ? (await import("./engines/markdown-full")).mount
        : kind === "json"
        ? (await import("./engines/json-full")).mount
        : kind === "mindmap"
        ? (await import("./engines/mindmap")).mount
        : kind === "word"
          ? (await import("./engines/word")).mount
          : kind === "sheet"
            ? (await import("./engines/sheet")).mount
            : kind === "pdf"
              ? (await import("./engines/pdf")).mount
              : (await import("./engines/image")).mount;
    engine = await mount({
      host: document.querySelector("#engine-host")!,
      content: doc.content,
      changed,
      notice: (message) => {
        note(message);
        const report =
          document.querySelector("#compatibility") ||
          Object.assign(document.createElement("div"), {
            id: "compatibility",
            className: "compatibility",
          });
        report.textContent = message;
        document.querySelector(".workspace")!.append(report);
      },
    });
    if (!document.querySelector('.actions [data-action="shortcuts"]')) {
      const shortcuts = document.createElement("button");
      shortcuts.innerHTML = ico("keyboard") + "快捷键";
      shortcuts.dataset.action = "shortcuts";
      document.querySelector(".actions")!.append(shortcuts);
    }
    const original = await db.assets.get(doc.id);
    if (original?.pending) {
      await engine.importFile(
        new File([original.blob], original.name, { type: original.blob.type }),
      );
      dirty = true;
      initializing = false;
      await persist();
      if (failed) throw new Error("导入内容保存失败，原文件仍已保留");
      await db.assets.update(doc.id, { pending: false });
    } else if (!existing) {
      initializing = false;
      dirty = true;
      await persist();
      if (failed) throw new Error("新文档保存失败，请检查本机存储空间");
      history.replaceState(null, "", `?id=${doc.id}`);
      note("已保存到本机");
    } else {
      initializing = false;
      if (dirty) await persist();
    }
    engineHost.setAttribute("aria-busy", "false");
    engineHost.dataset.ready = "true";
    workspaceElement.inert = false;
    if (existing && !original?.pending && !dirty && !failed)
      note("已从本机恢复");
    document
      .querySelector<HTMLInputElement>("#title")!
      .addEventListener("change", async (e) => {
        doc.title = (e.target as HTMLInputElement).value.trim() || "未命名";
        dirty = true;
        await persist();
      });
    return;
  }
  if (!active.includes(kind) || kind === "api") {
    document
      .querySelectorAll<HTMLButtonElement>(
        '[data-action="save"],[data-action="versions"]',
      )
      .forEach((b) => {
        b.disabled = true;
        b.title =
          kind === "api" ? "请求信息仅用于当前会话" : "编辑引擎尚未接入";
      });
    if (!active.includes(kind))
      document.querySelector<HTMLButtonElement>(
        '[data-action="export"]',
      )!.disabled = true;
    note(kind === "api" ? "请求信息仅用于当前会话" : "编辑引擎尚未接入");
    return;
  }
  editor = new EditorView({
    doc: doc.content,
    extensions: [
      basicSetup,
      kind === "markdown" ? markdown() : json(),
      ...(kind === "markdown" ? [markdownBindings()] : []),
      keymap.of([indentWithTab]),
      EditorView.lineWrapping,
      EditorView.updateListener.of((u) => {
        if (u.docChanged) {
          changed();
          const statistics = document.querySelector("#md-stats");
          if (statistics) {
            const text = u.state.doc.toString();
            statistics.textContent = `字数 ${text.replace(/\s/g, "").length} · 字符 ${text.length} · 行数 ${u.state.doc.lines}`;
          }
        }
      }),
    ],
    parent: document.querySelector("#editor")!,
  });
  renderPreview();
  if (kind === "markdown") {
    const bar = document.createElement("div");
    bar.className = "md-toolbar";
    for (const [id, label] of mdButtons) {
      const b = commandButton(
        id,
        label,
        () => {},
        [
          "bold",
          "italic",
          "strike",
          "quote",
          "bullet",
          "ordered",
          "link",
          "code",
        ].includes(id),
      );
      b.dataset.action = `md:${id}`;
      bar.append(b);
    }
    document.querySelector(".toolbar")!.after(bar);
    const mdStatus = document.createElement("div");
    mdStatus.className = "editor-status";
    const statistics = document.createElement("span");
    statistics.id = "md-stats";
    const sync = document.createElement("input");
    sync.type = "checkbox";
    sync.checked = true;
    sync.setAttribute("aria-label", "同步滚动");
    const syncLabel = document.createElement("label");
    syncLabel.append(sync, "同步滚动");
    mdStatus.append(statistics, syncLabel);
    document.querySelector(".workspace")!.append(mdStatus);
    const updateStats = () => {
      const text = editor!.state.doc.toString();
      statistics.textContent = `字数 ${text.replace(/\s/g, "").length} · 字符 ${text.length} · 行数 ${editor!.state.doc.lines}`;
    };
    updateStats();
    editor.dom.addEventListener("input", () =>
      requestAnimationFrame(updateStats),
    );
    const preview = document.querySelector<HTMLElement>("#preview")!;
    const source = editor.scrollDOM;
    let syncing = false;
    const follow = (from: HTMLElement, to: HTMLElement) => {
      if (!sync.checked || syncing) return;
      syncing = true;
      to.scrollTop =
        (from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight)) *
        (to.scrollHeight - to.clientHeight);
      requestAnimationFrame(() => {
        syncing = false;
      });
    };
    source.addEventListener("scroll", () => follow(source, preview));
    preview.addEventListener("scroll", () => follow(preview, source));
  }
  if (!existing) {
    doc = await save(doc, doc.content);
    history.replaceState(null, "", `?id=${doc.id}`);
    note("已保存到本机");
  }
  document
    .querySelector<HTMLInputElement>("#title")!
    .addEventListener("change", async (e) => {
      doc.title = (e.target as HTMLInputElement).value.trim() || "未命名";
      dirty = true;
      await persist();
    });
}
async function openFile() {
  await persist();
  if (failed) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept =
    ".md,.markdown,.txt,.json,.dasb,.xmind,.docx,.html,.xlsx,.pdf,.png,.jpg,.jpeg,.webp,.psd";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (file) await importLocalFile(file);
  };
  input.click();
}
async function importLocalFile(file: File) {
  await persist();
  if (failed) return;
    try {
      if (file.size > 30 * 1024 * 1024)
        throw new Error("当前支持最大30 MB文件");
      const ext = file.name.split(".").pop()!.toLowerCase();
      let k = (
        {
          md: "markdown",
          markdown: "markdown",
          txt: "markdown",
          json: "json",
          xmind: "mindmap",
          docx: "word",
          html: "word",
          xlsx: "sheet",
          pdf: "pdf",
          png: "image",
          jpg: "image",
          jpeg: "image",
          webp: "image",
          psd: "image",
        } as Record<string, string>
      )[ext];
      if (["docx", "xlsx", "xmind"].includes(ext)) await inspectOfficeZip(file);
      if (ext === "dasb") {
        const project = JSON.parse(await file.text());
        if (
          project.format !== "dasb-project" ||
          !engineKinds.includes(project.kind) ||
          typeof project.content !== "string"
        )
          throw new Error("项目文件无效");
        validateProjectModel(JSON.parse(project.content));
        k = project.kind;
      }
      if (!k) throw new Error("暂不支持此格式，请使用DOCX/XLSX等已支持格式");
      const d: Doc = {
        id: crypto.randomUUID(),
        kind: k,
        title: file.name,
        content: engineKinds.includes(k) ? "" : await file.text(),
        revision: 0,
        updatedAt: Date.now(),
      };
      if (engineKinds.includes(k)) {
        await db.transaction("rw", db.docs, db.assets, async () => {
          await db.docs.add(d);
          await db.assets.add({
            documentId: d.id,
            name: file.name,
            blob: file,
            pending: true,
          });
        });
      } else await save(d, d.content);
      location.href = link(d);
    } catch (e) {
      note((e as Error).message);
    }
}
let dragDepth=0;
document.addEventListener('dragenter',event=>{if(event.dataTransfer?.types.includes('Files')){event.preventDefault();dragDepth++;document.body.classList.add('file-dragging');}});
document.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files')){event.preventDefault();event.dataTransfer.dropEffect='copy';}});
document.addEventListener('dragleave',()=>{if(--dragDepth<=0){dragDepth=0;document.body.classList.remove('file-dragging');}});
document.addEventListener('drop',event=>{
  dragDepth=0;document.body.classList.remove('file-dragging');
  const file=event.dataTransfer?.files[0];if(!file)return;
  event.preventDefault();
  // Vditor handles dropped images in the active document itself.
  if(kind==='markdown'&&file.type.startsWith('image/')&&(event.target as Element)?.closest?.('.vditor'))return;
  event.stopImmediatePropagation();void importLocalFile(file);
},true);
let request: AbortController | undefined;
root.addEventListener("click", async (e) => {
  const el = (e.target as Element).closest<HTMLElement>("[data-action]");
  if (!el) return;
  const a = el.dataset.action!;
  try {
    if (a === "home") {
      e.preventDefault();
      await persist();
      if (!failed) location.href = "/";
    } else if (a === "new") {
      await persist();
      if (!failed) location.href = `/tools/${kind}/`;
    } else if (a === "open") await openFile();
    else if (a === "save") await persist();
    else if (a === "undo") {
      if (engine) engine.command?.("undo");
      else if (editor) undo(editor);
    } else if (a === "redo") {
      if (engine) engine.command?.("redo");
      else if (editor) redo(editor);
    } else if (a === "fullscreen") {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } else if (a === "original") {
      const original = await db.assets.get(doc.id);
      if (!original) throw new Error("此文档没有导入的原文件");
      download(original.blob, original.name, original.blob.type);
    } else if (a === "export" && engine) {
      const formats =
        kind === "markdown" ? ["md", "html"]
        : kind === "json" ? ["json"]
        : kind === "mindmap"
          ? ["xmind", "png", "svg", "md", "project"]
          : kind === "word"
            ? ["docx", "html", "project"]
            : kind === "sheet"
              ? ["xlsx", "project"]
              : kind === "pdf"
                ? ["pdf", "project"]
                : ["png", "jpg", "webp", "psd", "project"];
      show(
        "导出文件",
        '<label>格式 <select id="export-format">' +
          formats.map((f) => "<option>" + f + "</option>").join("") +
          '</select></label><button id="engine-export">生成文件</button><p>外部格式可能无法保留全部对象；项目备份保留本站编辑模型。</p>',
        true,
      );
      document
        .querySelector("#engine-export")!
        .addEventListener("click", async () => {
          const button =
            document.querySelector<HTMLButtonElement>("#engine-export")!;
          button.disabled = true;
          try {
            await engine!.exportFile(
              doc.title,
              (document.querySelector("#export-format") as HTMLSelectElement)
                .value,
            );
            note("文件已生成，下载已开始");
            document.querySelector("dialog")!.close();
          } catch (error) {
            note((error as Error).message);
            button.disabled = false;
          }
        });
    } else if (a === "export" && editor) {
      download(editor.state.doc.toString(), doc.title);
      note("文件已生成，下载已开始");
    } else if (a === "export" && kind === "api") {
      download(
        document.querySelector("#response")!.textContent || "",
        "response.txt",
      );
      note("响应文本已生成，下载已开始");
    } else if (a === "shortcuts" && engine) {
      show("快捷键", engine.shortcuts);
    } else if (a === "shortcuts") {
      show(
        "快捷键",
        "Ctrl/Cmd+S 保存；Ctrl/Cmd+Z 撤销；Ctrl/Cmd+Shift+Z 重做；Ctrl+Y 重做；Ctrl/Cmd+F 查找；Ctrl/Cmd+H 替换；Ctrl/Cmd+A 全选；Tab 缩进；Shift+Tab 取消缩进。中文输入法组合期间保留输入操作。浏览器保留的系统快捷键受浏览器限制。",
      );
    } else if (a.startsWith("md:") && editor) {
      const cmd = a.slice(3);
      if (cmd === "image") {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/png,image/jpeg,image/webp";
        input.onchange = async () => {
          try {
            const f = input.files?.[0];
            if (f) {
              if (f.size > 5e6) throw new Error("图片不超过5 MB");
              wrapSelection(
                editor!,
                "![本地图片](" + (await dataUrl(f)) + ")",
                "",
                "",
              );
            }
          } catch (e) {
            note((e as Error).message);
          }
        };
        input.click();
      } else if (cmd === "html") {
        download(
          '<!doctype html><meta charset="utf-8"><title>' +
            esc(doc.title) +
            "</title>" +
            document.querySelector("#preview")!.innerHTML,
          doc.title.replace(/\.[^.]+$/, "") + ".html",
          "text/html",
        );
      } else if (cmd === "toc") {
        show(
          "文档目录",
          Array.from(
            document.querySelectorAll(
              "#preview h1,#preview h2,#preview h3,#preview h4,#preview h5,#preview h6",
            ),
          )
            .map(
              (el) =>
                '<button data-heading="' +
                el.id +
                '">' +
                esc(el.textContent || "") +
                "</button>",
            )
            .join("") || "文档还没有标题",
          true,
        );
        document.querySelector("dialog")!.addEventListener("click", (e) => {
          const id = (e.target as HTMLElement).dataset.heading;
          if (id) {
            document.querySelector(".panes")!.className = "panes reading";
            document.getElementById(id)!.scrollIntoView({ block: "start" });
            document.querySelector("dialog")!.close();
          }
        });
      } else editMarkdown(editor, cmd);
    } else if (a === "versions") {
      const versions = await db.revisions
        .where("documentId")
        .equals(doc.id)
        .reverse()
        .limit(20)
        .toArray();
      show(
        "版本记录",
        versions
          .map(
            (v) =>
              `<button data-revision="${v.revision}">修订 ${v.revision} · ${new Date(v.createdAt).toLocaleString()}</button>`,
          )
          .join(""),
        true,
      );
    } else if (["source", "split", "reading"].includes(a)) {
      document.querySelector(".panes")!.className = `panes ${a}`;
    } else if ((a === "format" || a === "compact") && editor) {
      const text = editor.state.doc.toString();
      const errors: ParseError[] = [];
      parseTree(text, errors, { disallowComments: true });
      if (errors.length) throw new Error("请先修复 JSON 语法错误");
      const next =
        a === "format"
          ? applyEdits(
              text,
              format(text, undefined, { insertSpaces: true, tabSize: 2 }),
            )
          : compact(text);
      editor.dispatch({ changes: { from: 0, to: text.length, insert: next } });
    } else if (a.startsWith("delete:") || a.startsWith("restore:")) {
      const id = a.split(":")[1];
      await db.docs.update(id, {
        deletedAt: a.startsWith("delete:") ? Date.now() : undefined,
      });
      await portal();
    } else if (a === "backup") {
      download(
        await createBackup(),
        `dasb-backup-${Date.now()}.json`,
        "application/json",
      );
    } else if (a === "restore-backup") {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".json";
      input.onchange = async () => {
        try {
          const file = input.files?.[0];
          if (!file) return;
          if (file.size > 150 * 1024 * 1024)
            throw new Error("备份超过当前150 MB限制");
          const count = await restoreBackup(await file.text());
          await portal();
          note(`已恢复 ${count} 份文档为新副本`);
        } catch (e) {
          note((e as Error).message);
        }
      };
      input.click();
    } else if (a === "cancel") request?.abort();
    else if (a === "send") {
      request?.abort();
      const url = new URL(
        (document.querySelector("#url") as HTMLInputElement).value,
      );
      if (
        url.protocol !== "https:" &&
        !["localhost", "127.0.0.1"].includes(url.hostname)
      )
        throw new Error("请使用 HTTPS 地址");
      const headers = JSON.parse(
        (document.querySelector("#headers") as HTMLTextAreaElement).value,
      );
      request = new AbortController();
      const controller = request;
      const timeout = setTimeout(() => controller.abort(), 30000);
      const start = performance.now();
      const output = document.querySelector("#response")!;
      output.textContent = "请求中…";
      try {
        const method = (document.querySelector("#method") as HTMLSelectElement)
          .value;
        const res = await fetch(url, {
          method,
          headers,
          credentials: "omit",
          signal: controller.signal,
          body: ["GET", "HEAD"].includes(method)
            ? undefined
            : (document.querySelector("#body") as HTMLTextAreaElement).value,
        });
        const reader = res.body?.getReader();
        let size = 0;
        const chunks: Uint8Array[] = [];
        if (reader)
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > 5 * 1024 * 1024) {
              await reader.cancel();
              throw new Error("响应超过当前 5 MB 限制");
            }
            chunks.push(value);
          }
        output.textContent = `${res.status} ${res.statusText} · ${Math.round(performance.now() - start)} ms\n${[...res.headers].map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${await new Blob(chunks as BlobPart[]).text()}`;
      } catch (e) {
        output.textContent = `请求未完成：${(e as Error).message}。请检查网络、跨域、超时或浏览器限制。`;
      } finally {
        clearTimeout(timeout);
      }
    }
  } catch (e) {
    note((e as Error).message);
  }
});
function compact(text: string) {
  let out = "",
    quoted = false,
    escape = false;
  for (const c of text) {
    if (quoted) {
      out += c;
      if (escape) escape = false;
      else if (c === "\\") escape = true;
      else if (c === '"') quoted = false;
    } else if (c === '"') {
      quoted = true;
      out += c;
    } else if (!/\s/.test(c)) out += c;
  }
  return out;
}
function show(title: string, content: string, html = false) {
  const dialog = document.createElement("dialog");
  dialog.innerHTML = `<h2>${esc(title)}</h2><div>${html ? content : esc(content)}</div><button class="close">关闭</button>`;
  document.body.append(dialog);
  dialog
    .querySelector(".close")!
    .addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  dialog.addEventListener("click", async (e) => {
    const v = (e.target as HTMLElement).closest<HTMLElement>("[data-revision]");
    if (!v) return;
    const revision = await db.revisions.get([
      doc.id,
      Number(v.dataset.revision),
    ]);
    if (revision) {
      const copy = await save(
        {
          ...doc,
          id: crypto.randomUUID(),
          title: doc.title + " · 恢复副本",
          revision: 0,
        },
        revision.content,
      );
      location.href = link(copy);
    }
  });
  dialog.showModal();
}
document.addEventListener("keydown", (e) => {
  if (e.isComposing) return;
  if (initializing) {
    if ((e.ctrlKey || e.metaKey) && ["s", "o"].includes(e.key.toLowerCase()))
      e.preventDefault();
    return;
  }
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (e.shiftKey)
        document
          .querySelector<HTMLButtonElement>('[data-action=\"export\"]')
          ?.click();
      else void persist();
    } else if (e.key.toLowerCase() === "o") {
      e.preventDefault();
      void openFile();
    }
  }
});
window.addEventListener("beforeunload", (e) => {
  if (dirty || saving || failed) {
    e.preventDefault();
    e.returnValue = "";
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void persist();
});
channel.onmessage = (e) => {
  if (doc && e.data === doc.id)
    note("此文档在其他页面发生修改；保存时将检查冲突。");
};
void (kind === "home" || kind === "files" ? portal() : workspace()).catch(
  (e) => {
    root.innerHTML = `<main class="portal"><h1>无法打开本地工作区</h1><p>${esc((e as Error).message)}</p><p>请确认浏览器允许此网站保存数据。</p><a href="/files/">返回本地文件</a><button data-action="original">下载导入原文件</button><div id="notice"></div></main>`;
  },
);

document.addEventListener("fullscreenchange", () => {
  const b = document.querySelector<HTMLButtonElement>(
    '[data-action="fullscreen"]',
  );
  if (b) {
    const label = document.fullscreenElement ? "退出全屏" : "全屏";
    b.title = label;
    const span = b.querySelector("span");
    if (span) span.textContent = label;
  }
});
