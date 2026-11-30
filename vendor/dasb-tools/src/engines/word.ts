import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TableKitPlus } from "tiptap-table-plus";
import { PaginationPlus } from "tiptap-pagination-plus";
import Image from "@tiptap/extension-image";
import TextAlign from "@tiptap/extension-text-align";
import {
  TextStyle,
  FontFamily,
  FontSize,
  BackgroundColor,
} from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import * as mammoth from "mammoth";
import DOMPurify from "dompurify";
import { unzipSync, strFromU8 } from "fflate";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  HeadingLevel,
  ImageRun,
  ExternalHyperlink,
  Header,
  Footer,
  PageNumber,
} from "docx";
import { ribbon, field, dropdown, commandButton } from "./ui";
import {
  WordLayout,
  PageBreak,
  defaultLayout,
  normalizeLayout,
  pageDimensions,
  paperSizes,
  paragraphStyle,
  findText,
  type PageLayout,
} from "./word-layout";
import {
  tools,
  choose,
  dataUrl,
  project,
  readProject,
  nameWith,
  unbase64,
  type Mount,
} from "./shared";
import { download } from "../store";
function pt(value: string) {
  const n = parseFloat(value);
  return Number.isFinite(n)
    ? Math.round(n * (value.endsWith("px") ? 15 : 20))
    : 0;
}
function cssColor(value: string) {
  if (value.startsWith("#")) return value.slice(1);
  const m = value.match(/\d+/g);
  return (
    m
      ?.slice(0, 3)
      .map((v) => Number(v).toString(16).padStart(2, "0"))
      .join("") || "000000"
  );
}

export const mount: Mount = async (ctx) => {
  const host = ctx.host;
  let editor: Editor;
  let layout: PageLayout = normalizeLayout(
    ctx.content ? JSON.parse(ctx.content).attrs?.pageLayout : defaultLayout,
  );
  let zoom = 1;
  const run = (cmd: string) => {
    const chain = editor.chain().focus();
    const commands: Record<string, () => void> = {
      bold: () => {
        chain.toggleBold().run();
      },
      italic: () => {
        chain.toggleItalic().run();
      },
      underline: () => {
        chain.toggleUnderline().run();
      },
      strike: () => {
        chain.toggleStrike().run();
      },
      h1: () => {
        chain.toggleHeading({ level: 1 }).run();
      },
      h2: () => {
        chain.toggleHeading({ level: 2 }).run();
      },
      h3: () => {
        chain.toggleHeading({ level: 3 }).run();
      },
      paragraph: () => {
        chain.setParagraph().run();
      },
      bullet: () => {
        chain.toggleBulletList().run();
      },
      ordered: () => {
        chain.toggleOrderedList().run();
      },
      quote: () => {
        chain.toggleBlockquote().run();
      },
      undo: () => {
        chain.undo().run();
      },
      redo: () => {
        chain.redo().run();
      },
      left: () => {
        chain.setTextAlign("left").run();
      },
      center: () => {
        chain.setTextAlign("center").run();
      },
      right: () => {
        chain.setTextAlign("right").run();
      },
      justify: () => {
        chain.setTextAlign("justify").run();
      },
      table: () => {
        chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      },
      addRow: () => {
        chain.addRowAfter().run();
      },
      addColumn: () => {
        chain.addColumnAfter().run();
      },
      merge: () => {
        chain.mergeCells().run();
      },
      split: () => {
        chain.splitCell().run();
      },
      deleteTable: () => {
        chain.deleteTable().run();
      },
      link: () => {
        const href = prompt("链接地址（https://）");
        if (href && /^https:\/\//.test(href)) chain.setLink({ href }).run();
      },
      unlink: () => {
        chain.unsetLink().run();
      },
      image: () => {
        void choose("image/png,image/jpeg,image/webp")
          .then(async (f) => {
            if (f) {
              if (f.size > 5e6) throw new Error("图片不超过5 MB");
              editor
                .chain()
                .focus()
                .setImage({ src: await dataUrl(f), alt: f.name })
                .run();
            }
          })
          .catch((e) => ctx.notice(e.message));
      },
      clear: () => {
        chain.unsetAllMarks().clearNodes().run();
      },
      print: () => window.print(),
      pageBreak: () => {
        chain
          .insertContent([{ type: "pageBreak" }, { type: "paragraph" }])
          .run();
      },
      indent: () => {
        const a = editor.getAttributes(
          editor.isActive("heading") ? "heading" : "paragraph",
        );
        paragraphStyle(
          editor,
          "leftIndent",
          `${Math.min(144, (parseFloat(a.leftIndent) || 0) + 18)}pt`,
        );
      },
      outdent: () => {
        const a = editor.getAttributes(
          editor.isActive("heading") ? "heading" : "paragraph",
        );
        paragraphStyle(
          editor,
          "leftIndent",
          `${Math.max(0, (parseFloat(a.leftIndent) || 0) - 18)}pt`,
        );
      },
      superscript: () => {
        chain
          .setMark("textStyle", {
            baseline:
              editor.getAttributes("textStyle").baseline === "super"
                ? null
                : "super",
          })
          .run();
      },
      subscript: () => {
        chain
          .setMark("textStyle", {
            baseline:
              editor.getAttributes("textStyle").baseline === "sub"
                ? null
                : "sub",
          })
          .run();
      },
      highlight: () => {
        chain.setBackgroundColor("#fff29a").run();
      },
      outline: () => {
        outline.hidden = !outline.hidden;
      },
      search: () => {
        searchPanel.hidden = false;
        searchBox.focus();
      },
      deleteRow: () => {
        chain.deleteRow().run();
      },
      deleteColumn: () => {
        chain.deleteColumn().run();
      },
    };
    commands[cmd]?.();
  };
  const oldItems: [string, string][] = [
    ["undo", "撤销"],
    ["redo", "重做"],
    ["paragraph", "正文"],
    ["h1", "标题1"],
    ["h2", "标题2"],
    ["h3", "标题3"],
    ["bold", "加粗"],
    ["italic", "斜体"],
    ["underline", "下划线"],
    ["strike", "删除线"],
    ["bullet", "项目符号"],
    ["ordered", "编号"],
    ["quote", "引用"],
    ["left", "左对齐"],
    ["center", "居中"],
    ["right", "右对齐"],
    ["justify", "两端对齐"],
    ["link", "链接"],
    ["unlink", "取消链接"],
    ["image", "图片"],
    ["table", "表格"],
    ["addRow", "插入行"],
    ["addColumn", "插入列"],
    ["merge", "合并"],
    ["split", "拆分"],
    ["deleteTable", "删除表格"],
    ["clear", "清除格式"],
    ["print", "打印"],
  ];
  const labels = Object.fromEntries(oldItems);
  const items = (ids: string[]) =>
    ids.map(
      (id) =>
        [
          id,
          labels[id] ||
            (
              {
                pageBreak: "分页符",
                indent: "增加缩进",
                outdent: "减少缩进",
                superscript: "上标",
                subscript: "下标",
                highlight: "高亮",
                outline: "导航窗格",
                search: "查找替换",
                deleteRow: "删除行",
                deleteColumn: "删除列",
              } as any
            )[id],
        ] as [string, string],
    );
  const ui = ribbon(
    host,
    [
      {
        label: "开始",
        groups: [
          { label: "历史", items: items(["undo", "redo"]) },
          {
            label: "字体",
            items: items([
              "bold",
              "italic",
              "underline",
              "strike",
              "superscript",
              "subscript",
              "highlight",
              "clear",
            ]),
          },
          {
            label: "段落",
            items: items([
              "bullet",
              "ordered",
              "quote",
              "left",
              "center",
              "right",
              "justify",
              "outdent",
              "indent",
            ]),
          },
          { label: "样式", items: items(["paragraph", "h1", "h2", "h3"]) },
          { label: "编辑", items: items(["search"]) },
        ],
      },
      {
        label: "插入",
        groups: [
          {
            label: "页面与对象",
            items: items(["pageBreak", "image", "table", "link", "unlink"]),
          },
        ],
      },
      { label: "页面", groups: [] },
      {
        label: "表格",
        groups: [
          {
            label: "行列",
            items: items(["addRow", "addColumn", "deleteRow", "deleteColumn"]),
          },
          { label: "单元格", items: items(["merge", "split", "deleteTable"]) },
        ],
      },
      {
        label: "视图",
        groups: [{ label: "文档", items: items(["outline", "print"]) }],
      },
    ],
    run,
  );
  const formatting = document.createElement("div");
  formatting.className = "word-format-controls";
  const family = dropdown(
    "字体",
    [
      ["Microsoft YaHei", "微软雅黑"],
      ["SimSun", "宋体"],
      ["SimHei", "黑体"],
      ["Arial", "Arial"],
      ["Times New Roman", "Times New Roman"],
      ["Consolas", "Consolas"],
    ],
    (v) => editor.chain().focus().setFontFamily(v).run(),
  );
  const fontSize = dropdown(
    "字号",
    [
      "9",
      "10.5",
      "11",
      "12",
      "14",
      "16",
      "18",
      "22",
      "24",
      "28",
      "36",
      "48",
      "72",
    ].map((v) => [v, v]),
    (v) =>
      editor
        .chain()
        .focus()
        .setFontSize(v + "pt")
        .run(),
  );
  fontSize.value = "12";
  formatting.append(field("字体", family), field("字号", fontSize));
  const lineHeight = dropdown(
    "行距",
    ["1", "1.15", "1.5", "1.8", "2", "2.5", "3"].map((v) => [v, v + " 倍"]),
    (v) => paragraphStyle(editor, "lineHeight", v),
  );
  lineHeight.value = "1.8";
  formatting.append(field("行距", lineHeight));
  const paragraphInputs: Record<string, HTMLInputElement> = {};
  for (const [key, title] of [
    ["spaceBefore", "段前"],
    ["spaceAfter", "段后"],
    ["firstIndent", "首行缩进"],
  ]) {
    const input = document.createElement("input");
    paragraphInputs[key] = input;
    input.type = "number";
    input.min = "0";
    input.max = "144";
    input.value = key === "spaceAfter" ? "8" : "0";
    input.onchange = () =>
      paragraphStyle(
        editor,
        key,
        `${Math.max(0, Math.min(144, Number(input.value) || 0))}pt`,
      );
    formatting.append(field(title + "(pt)", input));
  }
  ui.panels[0].prepend(formatting);
  const color = document.createElement("input");
  color.type = "color";
  color.title = "文字颜色";
  color.addEventListener("input", () =>
    editor.chain().focus().setColor(color.value).run(),
  );
  formatting.append(field("文字颜色", color));
  const pageControls = document.createElement("div");
  pageControls.className = "word-page-controls";
  const setLayout = (patch: Partial<PageLayout>) => {
    layout = normalizeLayout({ ...layout, ...patch });
    editor.view.dispatch(editor.state.tr.setDocAttribute("pageLayout", layout));
    applyLayout();
  };
  const paper = dropdown(
    "纸张",
    [
      ["A4", "A4"],
      ["Letter", "Letter"],
      ["A3", "A3"],
    ],
    (v) => setLayout({ paper: v as PageLayout["paper"] }),
  );
  paper.value = layout.paper;
  const direction = dropdown(
    "纸张方向",
    [
      ["portrait", "纵向"],
      ["landscape", "横向"],
    ],
    (v) => setLayout({ landscape: v === "landscape" }),
  );
  direction.value = layout.landscape ? "landscape" : "portrait";
  const margin = document.createElement("input");
  margin.type = "number";
  margin.min = "5";
  margin.max = "70";
  margin.value = String(layout.margin);
  margin.onchange = () => setLayout({ margin: Number(margin.value) });
  const header = document.createElement("input");
  header.value = layout.header;
  header.maxLength = 500;
  header.onchange = () => setLayout({ header: header.value });
  const footer = document.createElement("input");
  footer.value = layout.footer;
  footer.maxLength = 500;
  footer.onchange = () => setLayout({ footer: footer.value });
  const pageNumbers = document.createElement("input");
  pageNumbers.type = "checkbox";
  pageNumbers.checked = layout.pageNumbers;
  pageNumbers.onchange = () => setLayout({ pageNumbers: pageNumbers.checked });
  pageControls.append(
    field("纸张", paper),
    field("方向", direction),
    field("页边距(mm)", margin),
    field("页眉", header),
    field("页脚", footer),
    field("页码", pageNumbers),
  );
  ui.panels[2].append(pageControls);
  const body = document.createElement("div");
  body.className = "word-body";
  const outline = document.createElement("aside");
  outline.className = "word-outline";
  outline.hidden = true;
  const stage = document.createElement("div");
  stage.className = "word-stage";
  const page = document.createElement("div");
  page.className = "word-page";
  const ruler = document.createElement("div");
  ruler.className = "word-ruler";
  ruler.setAttribute("aria-label", "水平标尺");
  for (let i = 0; i <= 20; i++) {
    const tick = document.createElement("span");
    tick.textContent = String(i);
    ruler.append(tick);
  }
  const pageHeader = document.createElement("div");
  pageHeader.className = "word-running-header";
  const pageFooter = document.createElement("div");
  pageFooter.className = "word-running-footer";
  const paperWrap = document.createElement("div");
  paperWrap.className = "word-paper";
  paperWrap.append(pageHeader, page, pageFooter);
  stage.append(ruler, paperWrap);
  body.append(outline, stage);
  host.append(body);
  const status = document.createElement("div");
  status.className = "editor-status";
  const counts = document.createElement("span");
  const zoomInput = document.createElement("input");
  zoomInput.type = "range";
  zoomInput.min = "50";
  zoomInput.max = "150";
  zoomInput.value = "100";
  zoomInput.oninput = () => {
    zoom = Number(zoomInput.value) / 100;
    applyLayout();
  };
  const zoomText = document.createElement("span");
  status.append(counts, field("缩放", zoomInput), zoomText);
  host.append(status);
  const printStyle = document.createElement("style");
  host.append(printStyle);
  let paginationLayout = "";
  function applyLayout() {
    paper.value = layout.paper;
    direction.value = layout.landscape ? "landscape" : "portrait";
    if (document.activeElement !== margin) margin.value = String(layout.margin);
    if (document.activeElement !== header) header.value = layout.header;
    if (document.activeElement !== footer) footer.value = layout.footer;
    pageNumbers.checked = layout.pageNumbers;
    const [w, h] = pageDimensions(layout);
    paperWrap.style.width = `${w}mm`;
    paperWrap.style.minHeight = `${h}mm`;
    paperWrap.style.padding = "0";
    if (editor && paginationLayout !== JSON.stringify(layout)) {
      paginationLayout = JSON.stringify(layout);
      const m = (layout.margin * 96) / 25.4;
      const escape = (v: string) => {
        const e = document.createElement("span");
        e.textContent = v;
        return e.innerHTML;
      };
      editor
        .chain()
        .updatePageWidth((w * 96) / 25.4)
        .updatePageHeight((h * 96) / 25.4)
        .updateMargins({ top: m, bottom: m, left: m, right: m })
        .updateHeaderContent(escape(layout.header), "")
        .updateFooterContent(
          escape(layout.footer),
          layout.pageNumbers ? "{page}" : "",
        )
        .run();
    }
    paperWrap.style.setProperty(
      "--word-content-min-height",
      `${h - layout.margin * 2}mm`,
    );
    paperWrap.style.zoom = String(zoom);
    ruler.style.width = `${w}mm`;
    ruler.style.zoom = String(zoom);
    pageHeader.textContent = layout.header;
    for (const el of [pageHeader, pageFooter]) {
      el.style.left = el.style.right = `${layout.margin}mm`;
    }
    pageFooter.textContent = layout.footer;
    zoomText.textContent = `${Math.round(zoom * 100)}%`;
    printStyle.textContent = `@media print{@page{size:${w}mm ${h}mm;margin:${layout.margin}mm}.word-paper{width:auto!important;padding:0!important;zoom:1!important}}`;
  }
  const searchPanel = document.createElement("div");
  searchPanel.className = "word-search engine-toolbar";
  searchPanel.hidden = true;
  const searchBox = document.createElement("input");
  searchBox.placeholder = "查找内容";
  searchBox.setAttribute("aria-label", "查找文档");
  const replacement = document.createElement("input");
  replacement.placeholder = "替换为";
  replacement.setAttribute("aria-label", "替换内容");
  const searchCount = document.createElement("span");
  let searchIndex = -1;
  const searchNext = () => {
    const ranges = findText(editor, searchBox.value);
    searchIndex = (searchIndex + 1) % Math.max(1, ranges.length);
    if (ranges.length)
      editor
        .chain()
        .focus()
        .setTextSelection(ranges[searchIndex])
        .scrollIntoView()
        .run();
    searchCount.textContent = ranges.length
      ? `${searchIndex + 1} / ${ranges.length}`
      : "没有匹配";
    return ranges;
  };
  searchBox.oninput = () => {
    searchIndex = -1;
  };
  searchBox.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchNext();
    }
  };
  const next = commandButton("search", "下一处", () => {
    searchNext();
  });
  const replace = commandButton("apply", "替换当前", () => {
    const ranges = findText(editor, searchBox.value);
    const current = ranges.find(
      (r) =>
        r.from === editor.state.selection.from &&
        r.to === editor.state.selection.to,
    );
    if (current)
      editor
        .chain()
        .focus()
        .insertContentAt(
          current,
          replacement.value ? { type: "text", text: replacement.value } : [],
        )
        .run();
    searchNext();
  });
  const all = commandButton("apply", "全部替换", () => {
    const ranges = findText(editor, searchBox.value);
    let chain = editor.chain().focus();
    for (const range of [...ranges].reverse())
      chain = chain.insertContentAt(
        range,
        replacement.value ? { type: "text", text: replacement.value } : [],
      );
    chain.run();
    searchCount.textContent = `已替换 ${ranges.length} 处`;
  });
  searchPanel.append(
    searchBox,
    replacement,
    next,
    replace,
    all,
    searchCount,
    commandButton("clear", "关闭查找", () => {
      searchPanel.hidden = true;
    }),
  );
  ui.root.after(searchPanel);
  editor = new Editor({
    element: page,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false }, underline: {} }),
      TableKitPlus.configure({ table: { resizable: true } }),
      PaginationPlus.configure({
        pageHeight: 1122.52,
        pageWidth: 793.7,
        marginTop: 96,
        marginBottom: 96,
        marginLeft: 96,
        marginRight: 96,
        contentMarginTop: 0,
        contentMarginBottom: 0,
        pageGap: 24,
        pageBreakBackground: "#e4ebef",
        headerLeft: "",
        footerRight: "",
      }),
      Image.configure({ allowBase64: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      BackgroundColor,
      WordLayout,
      PageBreak,
    ],
    content: ctx.content ? JSON.parse(ctx.content) : "<p></p>",
    onUpdate: () => {
      layout = normalizeLayout(editor.state.doc.attrs.pageLayout);
      applyLayout();
      ctx.changed();
      updateView();
      refreshPagination();
    },
    onSelectionUpdate: () => updateSelection(),
    editorProps: {
      transformPastedHTML: (html) => {
        const d = new DOMParser().parseFromString(
          DOMPurify.sanitize(html),
          "text/html",
        );
        d.querySelectorAll("img").forEach((i) => {
          if (!/^data:image\/(png|jpeg|webp);base64,/i.test(i.src)) i.remove();
        });
        return d.body.innerHTML;
      },
      attributes: { "aria-label": "文档正文", spellcheck: "true" },
    },
  });
  let paginationFrame = 0;
  function refreshPagination() {
    cancelAnimationFrame(paginationFrame);
    paginationFrame = requestAnimationFrame(() => {
      const dom = editor.view.dom,
        base = dom.getBoundingClientRect();
      const [, height] = pageDimensions(layout),
        pageHeight = (height * 96) / 25.4,
        period = pageHeight + 24;
      for (const node of dom.querySelectorAll<HTMLElement>(
        "[data-page-break]",
      )) {
        const y = (node.getBoundingClientRect().top - base.top) / zoom;
        const target =
          (Math.floor((y + 0.5) / period) + 1) * period +
          (layout.margin * 96) / 25.4;
        const size = Math.max(1, Math.round(target - y));
        if (Math.abs(node.offsetHeight - size) > 1)
          node.style.height = size + "px";
      }
      updateView();
    });
  }
  const paginationObserver = new ResizeObserver(refreshPagination);
  paginationObserver.observe(editor.view.dom);
  function updateSelection() {
    if (!editor) return;
    for (const cmd of [
      "bold",
      "italic",
      "underline",
      "strike",
      "h1",
      "h2",
      "h3",
      "paragraph",
      "bullet",
      "ordered",
    ]) {
      const active =
        cmd[0] === "h" && cmd.length === 2
          ? editor.isActive("heading", { level: Number(cmd[1]) })
          : editor.isActive(
              ({ bullet: "bulletList", ordered: "orderedList" } as any)[cmd] ||
                cmd,
            );
      ui.root
        .querySelector(`[data-command="${cmd}"]`)
        ?.setAttribute("aria-pressed", String(active));
    }
    for (const cmd of [
      "addRow",
      "addColumn",
      "deleteRow",
      "deleteColumn",
      "merge",
      "split",
      "deleteTable",
    ]) {
      const b = ui.root.querySelector<HTMLButtonElement>(
        `[data-command="${cmd}"]`,
      );
      if (b)
        b.disabled = !(editor.can() as any)[
          (
            {
              addRow: "addRowAfter",
              addColumn: "addColumnAfter",
              merge: "mergeCells",
              split: "splitCell",
            } as any
          )[cmd] || cmd
        ]?.();
    }
    const style = editor.getAttributes("textStyle");
    family.value = style.fontFamily || "Microsoft YaHei";
    fontSize.value = String(parseFloat(style.fontSize) || 12);
    const paragraph = editor.getAttributes(
      editor.isActive("heading") ? "heading" : "paragraph",
    );
    lineHeight.value = String(paragraph.lineHeight || "1.8");
    for (const [key, input] of Object.entries(paragraphInputs))
      if (document.activeElement !== input)
        input.value = String(parseFloat(paragraph[key]) || 0);
  }
  function updateView() {
    const total = Math.max(
      1,
      editor.view.dom.querySelectorAll(".rm-page-break").length,
    );
    counts.dataset.pages = String(total);
    counts.textContent = `共 ${total} 页 · 字数 ${editor.getText().replace(/\s/g, "").length} · ${layout.paper} ${layout.landscape ? "横向" : "纵向"} · 手动分页 ${editor.state.doc.content.content.filter((n) => n.type.name === "pageBreak").length + 1} 段`;
    outline.replaceChildren(
      Object.assign(document.createElement("h3"), { textContent: "文档导航" }),
    );
    editor.state.doc.descendants((n, pos) => {
      if (n.type.name === "heading") {
        const b = document.createElement("button");
        b.textContent = n.textContent || "空标题";
        b.style.paddingLeft = `${12 + (n.attrs.level - 1) * 12}px`;
        b.onclick = () =>
          editor
            .chain()
            .focus()
            .setTextSelection(pos + 1)
            .scrollIntoView()
            .run();
        outline.append(b);
      }
    });
    updateSelection();
  }
  const key = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && ["f", "h"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      run("search");
      if (e.key.toLowerCase() === "h") replacement.focus();
    }
    if (
      mod &&
      !e.shiftKey &&
      ["l", "e", "r", "j"].includes(e.key.toLowerCase())
    ) {
      e.preventDefault();
      run(
        ({ l: "left", e: "center", r: "right", j: "justify" } as any)[
          e.key.toLowerCase()
        ],
      );
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === "l") {
      e.preventDefault();
      run("bullet");
    }
    if (mod && e.key.toLowerCase() === "m") {
      e.preventDefault();
      run(e.shiftKey ? "outdent" : "indent");
    }
    if (mod && !e.shiftKey && ["1", "2", "5"].includes(e.key)) {
      e.preventDefault();
      paragraphStyle(editor, "lineHeight", e.key === "5" ? "1.5" : e.key);
    }
    if (mod && e.key === "=") {
      e.preventDefault();
      run(e.shiftKey ? "superscript" : "subscript");
    }
    if (mod && e.key.toLowerCase() === "p") {
      e.preventDefault();
      run("print");
    }
  };
  window.addEventListener("keydown", key);
  applyLayout();
  updateView();
  return {
    serialize: () => JSON.stringify(editor.getJSON()),
    command: run,
    shortcuts:
      "Ctrl/Cmd+B 加粗；I 斜体；U 下划线；Shift+X 删除线；Alt+1/2/3 标题；Shift+7 编号；Shift+8 项目符号；Z 撤销；Shift+Z 重做；表格 Tab 下一格。浏览器保留的键位无法完全覆盖。",
    importFile: async (file) => {
      if (/\.dasb$/i.test(file.name))
        editor.commands.setContent(JSON.parse(await readProject(file, "word")));
      else if (/\.docx$/i.test(file.name)) {
        const result = await mammoth.convertToHtml(
          { arrayBuffer: await file.arrayBuffer() },
          {
            convertImage: mammoth.images.imgElement(async (image) => ({
              src: `data:${image.contentType};base64,${await image.read("base64")}`,
            })),
          },
        );
        const clean = DOMPurify.sanitize(result.value);
        const dom = new DOMParser().parseFromString(clean, "text/html");
        dom.querySelectorAll("img").forEach((img) => {
          if (!/^data:image\/(png|jpeg|webp);base64,/i.test(img.src))
            img.remove();
        });
        editor.commands.setContent(dom.body.innerHTML);
        // Preserve a single section's paper setup; multi-section layout still needs a richer document model.
        const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
        const xml = new DOMParser().parseFromString(
          strFromU8(archive["word/document.xml"]),
          "application/xml",
        );
        const size = xml.getElementsByTagName("w:pgSz")[0];
        const margins = xml.getElementsByTagName("w:pgMar")[0];
        if (size) {
          const w = Number(size.getAttribute("w:w")) / 56.6929;
          const h = Number(size.getAttribute("w:h")) / 56.6929;
          const short = Math.min(w, h);
          setLayout({
            paper:
              Math.abs(short - 297) < 3
                ? "A3"
                : Math.abs(short - 215.9) < 3
                  ? "Letter"
                  : "A4",
            landscape: w > h,
            margin: margins
              ? Number(margins.getAttribute("w:left")) / 56.6929
              : 25.4,
          });
        }
        ctx.notice(
          "已导入可编辑兼容副本；分页、分节、域、浮动对象、批注和修订不能完整保留。原文件已保留，可从“原文件”下载。" +
            (result.messages.length
              ? ` 解析器报告 ${result.messages.length} 项提示。`
              : ""),
        );
      } else if (/\.html?$/i.test(file.name)) {
        const dom = new DOMParser().parseFromString(
          DOMPurify.sanitize(await file.text()),
          "text/html",
        );
        dom.querySelectorAll("img").forEach((i) => {
          if (!i.src.startsWith("data:image/")) i.remove();
        });
        editor.commands.setContent(dom.body.innerHTML);
      } else
        editor.commands.setContent(
          `<p>${(await file.text()).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!).replace(/\n/g, "</p><p>")}</p>`,
        );
      layout = normalizeLayout(editor.state.doc.attrs.pageLayout);
      paper.value = layout.paper;
      direction.value = layout.landscape ? "landscape" : "portrait";
      margin.value = String(layout.margin);
      header.value = layout.header;
      footer.value = layout.footer;
      pageNumbers.checked = layout.pageNumbers;
      applyLayout();
      updateView();
      ctx.changed();
    },
    exportFile: async (name, format = "docx") => {
      if (format === "project")
        return project(JSON.stringify(editor.getJSON()), name, "word");
      if (format === "html") {
        const safe = (s: string) =>
          s.replace(
            /[&<>"']/g,
            (c) =>
              ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
              })[c]!,
          );
        const [w, h] = pageDimensions(layout);
        download(
          `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${safe(name)}</title><style>@page{size:${w}mm ${h}mm;margin:${layout.margin}mm}body{font-family:"Microsoft YaHei",sans-serif;max-width:${w - layout.margin * 2}mm;margin:24px auto;line-height:1.8}table{border-collapse:collapse;width:100%}td,th{border:1px solid #bbb;padding:8px}img{max-width:100%}[data-page-break]{break-after:page;border:0;color:transparent}header,footer{color:#777;font-size:10pt}</style><header>${safe(layout.header)}</header>${editor.getHTML()}<footer>${safe(layout.footer)}</footer></html>`,
          nameWith(name, "html"),
          "text/html",
        );
        return;
      }
      const dom = new DOMParser().parseFromString(
        editor.getHTML(),
        "text/html",
      );
      const inline = (node: Node, marks: Record<string, any> = {}): any[] => {
        if (node.nodeType === Node.TEXT_NODE)
          return [new TextRun({ text: node.textContent || "", ...marks })];
        const el = node as HTMLElement;
        const tag = el.tagName?.toLowerCase();
        if (tag === "br") return [new TextRun({ break: 1 })];
        if (tag === "img") {
          const src = el.getAttribute("src") || "";
          const match = /^data:image\/(png|jpeg|jpg);base64,(.+)$/.exec(src);
          if (!match) return [new TextRun("[不支持的图片格式]")];
          return [
            new ImageRun({
              data: unbase64(match[2]),
              type: match[1] === "png" ? "png" : "jpg",
              transformation: {
                width: Math.min(Number(el.getAttribute("width")) || 400, 600),
                height: Number(el.getAttribute("height")) || 240,
              },
            }),
          ];
        }
        const next = {
          ...marks,
          bold: marks.bold || tag === "strong",
          italics: marks.italics || tag === "em",
          strike: marks.strike || tag === "s",
          underline: tag === "u" ? {} : marks.underline,
          font: el.style?.fontFamily || marks.font,
          size:
            el.style?.fontSize && /pt|px/.test(el.style.fontSize)
              ? Math.round(
                  parseFloat(el.style.fontSize) *
                    (el.style.fontSize.endsWith("px") ? 1.5 : 2),
                )
              : marks.size,
          color: el.style?.color ? cssColor(el.style.color) : marks.color,
          shading: el.style?.backgroundColor
            ? { fill: cssColor(el.style.backgroundColor) }
            : marks.shading,
          superScript: el.style?.verticalAlign === "super" || marks.superScript,
          subScript: el.style?.verticalAlign === "sub" || marks.subScript,
        };
        const children = Array.from(node.childNodes).flatMap((n) =>
          inline(n, next),
        );
        if (tag === "a")
          return [
            new ExternalHyperlink({
              link: el.getAttribute("href") || "",
              children,
            }),
          ];
        return children;
      };
      const blocks = (parent: Element): any[] =>
        Array.from(parent.children).flatMap<any>((el) => {
          const tag = el.tagName.toLowerCase();
          if (el.hasAttribute("data-page-break"))
            return [new Paragraph({ pageBreakBefore: true })];
          if (tag === "table") {
            return [
              new Table({
                rows: Array.from(el.querySelectorAll("tr")).map(
                  (row) =>
                    new TableRow({
                      children: Array.from(row.children).map(
                        (cell) =>
                          new TableCell({
                            columnSpan:
                              Number(cell.getAttribute("colspan")) || 1,
                            rowSpan: Number(cell.getAttribute("rowspan")) || 1,
                            children: blocks(cell).length
                              ? blocks(cell)
                              : [new Paragraph({ children: inline(cell) })],
                          }),
                      ),
                    }),
                ),
              }),
            ];
          }
          if (tag === "ul" || tag === "ol")
            return Array.from(el.children).map(
              (li) =>
                new Paragraph({
                  children: inline(li),
                  bullet: tag === "ul" ? { level: 0 } : undefined,
                  numbering:
                    tag === "ol" ? { reference: "list", level: 0 } : undefined,
                }),
            );
          const level = /^h([1-6])$/.exec(tag);
          return [
            new Paragraph({
              children: inline(el),
              heading: level
                ? HeadingLevel[
                    `HEADING_${level[1]}` as keyof typeof HeadingLevel
                  ]
                : undefined,
              alignment: (el as HTMLElement).style.textAlign as any,
              spacing: {
                before: pt((el as HTMLElement).style.marginTop),
                after: pt((el as HTMLElement).style.marginBottom),
                line: Math.round(
                  (parseFloat((el as HTMLElement).style.lineHeight) || 1.8) *
                    240,
                ),
              },
              indent: {
                left: pt((el as HTMLElement).style.marginLeft),
                firstLine: pt((el as HTMLElement).style.textIndent),
              },
            }),
          ];
        });
      const out = new Document({
        numbering: {
          config: [
            {
              reference: "list",
              levels: [
                { level: 0, format: "decimal", text: "%1.", alignment: "left" },
              ],
            },
          ],
        },
        sections: [
          {
            properties: {
              page: {
                size: {
                  width: Math.round(paperSizes[layout.paper][0] * 56.6929),
                  height: Math.round(paperSizes[layout.paper][1] * 56.6929),
                  orientation: layout.landscape ? "landscape" : "portrait",
                },
                margin: {
                  top: Math.round(layout.margin * 56.6929),
                  bottom: Math.round(layout.margin * 56.6929),
                  left: Math.round(layout.margin * 56.6929),
                  right: Math.round(layout.margin * 56.6929),
                },
              },
            },
            headers: {
              default: new Header({
                children: [new Paragraph({ text: layout.header })],
              }),
            },
            footers: {
              default: new Footer({
                children: [
                  new Paragraph({
                    alignment: "center",
                    children: [
                      new TextRun(layout.footer),
                      ...(layout.pageNumbers
                        ? [
                            new TextRun({
                              children: [
                                " ",
                                PageNumber.CURRENT,
                                " / ",
                                PageNumber.TOTAL_PAGES,
                              ],
                            }),
                          ]
                        : []),
                    ],
                  }),
                ],
              }),
            },
            children: blocks(dom.body),
          },
        ],
      });
      download(
        await Packer.toBlob(out),
        nameWith(name, "docx"),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
    },
    dispose: () => {
      paginationObserver.disconnect();
      cancelAnimationFrame(paginationFrame);
      window.removeEventListener("keydown", key);
      editor.destroy();
    },
  };
};
