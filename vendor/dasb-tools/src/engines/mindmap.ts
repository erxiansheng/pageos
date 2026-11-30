import MindMap from "simple-mind-map";
import RainbowLines from "simple-mind-map/src/plugins/RainbowLines";
import TouchEvent from "simple-mind-map/src/plugins/TouchEvent";
import Drag from "simple-mind-map/src/plugins/Drag";
import Select from "simple-mind-map/src/plugins/Select";
import KeyboardNavigation from "simple-mind-map/src/plugins/KeyboardNavigation";
import AssociativeLine from "simple-mind-map/src/plugins/AssociativeLine";
import OuterFrame from "simple-mind-map/src/plugins/OuterFrame";
import Export from "simple-mind-map/src/plugins/Export";
import ExportXMind from "simple-mind-map/src/plugins/ExportXMind";
import Search from "simple-mind-map/src/plugins/Search";
import NodeBase64ImageStorage from "simple-mind-map/src/plugins/NodeBase64ImageStorage";
import xmind from "simple-mind-map/src/parse/xmind";
import "simple-mind-map/dist/simpleMindMap.esm.css";
import {
  tools,
  project,
  nameWith,
  choose,
  dataUrl,
  type Mount,
  readProject,
} from "./shared";
import { download } from "../store";
import { field, dropdown, commandButton, formDialog } from "./ui";
for (const plugin of [
  Drag,
  RainbowLines,
  TouchEvent,
  Select,
  KeyboardNavigation,
  AssociativeLine,
  OuterFrame,
  Export,
  ExportXMind,
  Search,
  NodeBase64ImageStorage,
])
  (MindMap as any).usePlugin(plugin);
export const mount: Mount = async (ctx) => {
  const { host, changed, notice } = ctx;
  host.classList.add("mindmap-engine");
  let map: any;
  const run = (cmd: string) => {
    try {
      if (["copy", "cut", "paste"].includes(cmd)) {
        void Promise.resolve(map.renderer[cmd]()).catch((e: any) =>
          notice(e.message),
        );
      } else if (cmd === "rename")
        map.renderer.textEdit.show({ node: map.renderer.activeNodeList[0] });
      else if (cmd === "toggle-expand") map.renderer.toggleActiveExpand();
      else if (cmd === "zoom-in") map.view.enlarge();
      else if (cmd === "zoom-out") map.view.narrow();
      else if (cmd === "fit") map.view.fit();
      else if (cmd === "layout") {
        const layouts = [
          "logicalStructure",
          "mindMap",
          "organizationStructure",
          "catalogOrganization",
          "timeline",
          "fishbone",
        ];
        const next =
          layouts[
            (layouts.indexOf(map.getData(true).layout) + 1) % layouts.length
          ];
        map.setLayout(next);
        changed();
      } else if (cmd === "relation")
        map.associativeLine.createLineFromActiveNode();
      else if (cmd === "undo") map.execCommand("BACK");
      else if (cmd === "redo") map.execCommand("FORWARD");
      else if (cmd === "image") {
        void choose("image/png,image/jpeg,image/webp")
          .then(async (f) => {
            if (f) {
              if (f.size > 5 * 1024 * 1024) throw new Error("图片不超过5 MB");
              for (const node of map.renderer.activeNodeList)
                map.execCommand("SET_NODE_IMAGE", node, {
                  url: await dataUrl(f),
                  title: f.name,
                  width: 160,
                  height: 100,
                });
            }
          })
          .catch((e) => notice(e.message));
      } else if (cmd === "note" || cmd === "hyperlink" || cmd === "tag") {
        const list = [...map.renderer.activeNodeList];
        if (!list.length) return;
        const label =
          cmd === "note"
            ? "节点备注"
            : cmd === "tag"
              ? "标签（逗号分隔）"
              : "链接地址";
        const key =
          cmd === "note" ? "note" : cmd === "tag" ? "tag" : "hyperlink";
        const original = list[0].getData(key);
        void formDialog(host, label, [
          {
            key: "value",
            label,
            value: Array.isArray(original)
              ? original.join(",")
              : original?.url || original || "",
          },
        ]).then((values) => {
          if (!values) return;
          if (
            cmd === "hyperlink" &&
            values.value &&
            !/^https?:\/\//i.test(values.value)
          ) {
            notice("请输入 http 或 https 链接");
            return;
          }
          for (const node of list)
            map.execCommand(
              cmd === "note"
                ? "SET_NODE_NOTE"
                : cmd === "tag"
                  ? "SET_NODE_TAG"
                  : "SET_NODE_HYPERLINK",
              node,
              cmd === "tag"
                ? values.value
                    .split(/[,，]/)
                    .map((s) => s.trim())
                    .filter(Boolean)
                : values.value,
            );
        });
      } else map.execCommand(cmd);
    } catch (e) {
      notice((e as Error).message);
    }
  };
  const toolbar = tools(
    host,
    [
      ["INSERT_CHILD_NODE", "子主题"],
      ["INSERT_NODE", "同级主题"],
      ["INSERT_PARENT_NODE", "父主题"],
      ["REMOVE_NODE", "删除"],
      ["BACK", "撤销"],
      ["FORWARD", "重做"],
      ["ADD_GENERALIZATION", "概要"],
      ["ADD_OUTER_FRAME", "外框"],
      ["relation", "关联线"],
      ["EXPAND_ALL", "全部展开"],
      ["UNEXPAND_ALL", "全部收起"],
      ["note", "备注"],
      ["image", "图片"],
      ["hyperlink", "超链接"],
      ["tag", "标签"],
      ["layout", "切换布局"],
      ["zoom-in", "放大"],
      ["zoom-out", "缩小"],
      ["fit", "适应画布"],
    ],
    run,
  );
  toolbar.classList.add("mindmap-floating-tools");
  const more = document.createElement("details");
  more.className = "mindmap-more";
  more.innerHTML = "<summary>插入与编辑</summary>";
  const extra = document.createElement("div");
  extra.className = "mindmap-more-panel";
  for (const button of [
    ...toolbar.querySelectorAll<HTMLButtonElement>("button"),
  ]) {
    if (
      ![
        "INSERT_CHILD_NODE",
        "INSERT_NODE",
        "BACK",
        "FORWARD",
        "ADD_GENERALIZATION",
        "ADD_OUTER_FRAME",
        "relation",
      ].includes(button.dataset.command!)
    )
      extra.append(button);
    else {
      button.title = button.getAttribute("aria-label") || "";
      button.classList.add("icon-only");
      button.querySelector("span")?.remove();
    }
  }
  more.append(extra);
  toolbar.append(more);
  const canvas = document.createElement("div");
  canvas.className = "mindmap-stage";
  const stage = document.createElement("div");
  stage.className = "mindmap-body";
  const inspector = document.createElement("aside");
  inspector.className = "mindmap-inspector";
  stage.append(canvas, inspector);
  host.append(stage);
  const data = ctx.content
    ? JSON.parse(ctx.content)
    : {
        root: {
          data: { text: "中心主题" },
          children: ["#ff666b", "#ffa267", "#96d2b7", "#83ded5"].map(
            (fillColor, i) => ({
              data: { text: `分支主题 ${i + 1}`, fillColor, color: "#111111" },
              children: [],
            }),
          ),
        },
        layout: "logicalStructure",
      };
  map = new (MindMap as any)({
    el: canvas,
    data: data.root || data,
    layout: data.layout || "logicalStructure",
    viewData: data.view,
    theme: "default",
    themeConfig: data.theme?.config || {
      root: { fillColor: "#000000", color: "#ffffff", fontSize: 28 },
      second: { fillColor: "#f1eaff", color: "#4b2984" },
      lineColor: "#ad8cf0",
      backgroundColor: "#ffffff",
    },
    enableFreeDrag: true,
    enableAutoEnterTextEditWhenKeydown: true,
    enableShortcutOnlyWhenMouseInSvg: false,
    customCheckEnableShortcut: (event: KeyboardEvent) =>
      !!(event.target as Element)?.closest?.(".smm-node-edit-wrap") ||
      !(event.target as Element)?.closest?.(
        "input,textarea,select,button,summary,[role=menu],[contenteditable=true]",
      ),
    rainbowLinesConfig: {
      open: data.rainbow !== false,
      colorsList: ["#ff666b", "#ffa267", "#96d2b7", "#83ded5", "#baa0ee"],
    },
  });
  if (data.theme) map.setTheme(data.theme.template || "default");
  if (!data.view) {
    const fitOnce = () => {
      map.off("node_tree_render_end", fitOnce);
      map.view.fit();
    };
    map.on("node_tree_render_end", fitOnce);
  }
  inspector.innerHTML = "<h3>画布与样式</h3>";
  const layout = dropdown(
    "导图布局",
    [
      ["logicalStructure", "逻辑图"],
      ["mindMap", "思维导图"],
      ["organizationStructure", "组织结构"],
      ["catalogOrganization", "目录组织"],
      ["timeline", "时间轴"],
      ["fishbone", "鱼骨图"],
    ],
    (value) => {
      map.setLayout(value);
      changed();
    },
  );
  layout.value = data.layout || "logicalStructure";
  inspector.append(field("布局", layout));
  const presets = document.createElement("div");
  presets.className = "mindmap-themes";
  ["#ff666b", "#ffa267", "#96d2b7", "#83ded5", "#8bbafa", "#c4a0e9"].forEach(
    (color, i) => {
      const button = document.createElement("button");
      button.setAttribute("aria-label", `配色方案 ${i + 1}`);
      button.innerHTML =
        '<svg viewBox="0 0 76 42" aria-hidden="true"><path d="M24 21H38L48 10M38 21L48 32" fill="none" stroke="' +
        color +
        '"/><rect x="2" y="15" width="24" height="12" rx="2" fill="black"/><rect x="47" y="4" width="25" height="12" rx="2" fill="' +
        color +
        '"/><rect x="47" y="26" width="25" height="12" rx="2" fill="' +
        color +
        '"/></svg>';
      button.onclick = () => {
        map.setThemeConfig({
          ...map.getCustomThemeConfig(),
          root: { fillColor: "#000000", color: "#ffffff", fontSize: 28 },
          second: { fillColor: color, color: "#111111" },
          lineColor: color,
        });
        const recolor = (node: any, root = false) => {
          map.execCommand("SET_NODE_STYLES", node, {
            fillColor: root ? "#000000" : color,
            color: root ? "#ffffff" : "#111111",
            lineColor: color,
          });
          node.children.forEach((child: any) => recolor(child));
        };
        recolor(map.renderer.root, true);
        rainbow.checked = false;
        rainbow.onchange!(new Event("change"));
        changed();
      };
      presets.append(button);
    },
  );
  inspector.append(presets);
  const rainbow = document.createElement("input");
  rainbow.type = "checkbox";
  rainbow.checked = data.rainbow !== false;
  rainbow.onchange = () => {
    map.rainbowLines.updateRainLinesConfig({
      open: rainbow.checked,
      colorsList: ["#ff666b", "#ffa267", "#96d2b7", "#83ded5", "#baa0ee"],
    });
    changed();
  };
  inspector.append(field("彩虹分支", rainbow));
  const themeColor = document.createElement("input");
  themeColor.type = "color";
  themeColor.value = data.theme?.config?.backgroundColor || "#ffffff";
  themeColor.oninput = () => {
    map.setThemeConfig({
      ...map.getCustomThemeConfig(),
      backgroundColor: themeColor.value,
    });
    changed();
  };
  inspector.append(field("画布背景", themeColor));
  const separator = document.createElement("h3");
  separator.textContent = "节点样式";
  inspector.append(separator);
  const nodeInputs: HTMLInputElement[] = [];
  for (const [key, title, type] of [
    ["fillColor", "节点背景", "color"],
    ["color", "节点文字颜色", "color"],
    ["fontSize", "节点字号", "number"],
    ["borderRadius", "节点圆角", "number"],
    ["lineWidth", "分支线宽", "number"],
  ]) {
    const input = document.createElement("input");
    input.type = type;
    input.disabled = true;
    if (type === "number") {
      input.min = "0";
      input.max = key === "fontSize" ? "100" : "50";
    }
    input.dataset.style = key;
    nodeInputs.push(input);
    input.onchange = () => {
      const value =
        type === "color"
          ? input.value
          : Math.max(
              key === "fontSize" ? 8 : 0,
              Math.min(key === "fontSize" ? 100 : 50, Number(input.value) || 0),
            );
      for (const node of map.renderer.activeNodeList)
        map.execCommand("SET_NODE_STYLE", node, key, value);
    };
    inspector.append(field(title, input));
  }
  map.on("node_active", (_node: any, list: any[]) => {
    const active = list?.[0] || map.renderer.activeNodeList[0];
    nodeInputs.forEach((input) => {
      input.disabled = !active;
      const key = input.dataset.style!;
      const value = active?.getStyle(key);
      input.value =
        input.type === "color" && !/^#[a-f\d]{6}$/i.test(value)
          ? "#773cf1"
          : String(value ?? (key === "fontSize" ? 16 : 0));
    });
  });
  const search = document.createElement("input");
  search.placeholder = "查找主题";
  search.setAttribute("aria-label", "查找主题");
  search.onkeydown = (e) => {
    if (e.key === "Enter") map.search.search(search.value);
  };
  inspector.append(
    field("搜索", search),
    commandButton("search", "查找下一主题", () =>
      map.search.search(search.value),
    ),
  );
  const key = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      search.focus();
    }
  };
  window.addEventListener("keydown", key);
  const context = document.createElement("div");
  context.className = "mindmap-context-menu";
  context.hidden = true;
  context.setAttribute("role", "menu");
  host.append(context);
  const contextItems: [string, string][] = [
    ["rename", "编辑主题 F2"],
    ["INSERT_CHILD_NODE", "子主题 Tab"],
    ["INSERT_NODE", "同级主题 Enter"],
    ["INSERT_PARENT_NODE", "父主题 Shift+Tab"],
    ["copy", "复制 Ctrl+C"],
    ["cut", "剪切 Ctrl+X"],
    ["paste", "粘贴 Ctrl+V"],
    ["toggle-expand", "展开 / 收起"],
    ["UP_NODE", "上移 Ctrl+↑"],
    ["DOWN_NODE", "下移 Ctrl+↓"],
    ["note", "备注"],
    ["hyperlink", "超链接"],
    ["tag", "标签"],
    ["REMOVE_NODE", "删除 Delete"],
  ];
  contextItems.forEach(([cmd, label]) => {
    const button = commandButton(cmd, label, () => {
      run(cmd);
      context.hidden = true;
    });
    button.setAttribute("role", "menuitem");
    context.append(button);
  });
  const showContext = (event: MouseEvent) => {
    event.preventDefault();
    const b = host.getBoundingClientRect();
    context.hidden = false;
    context.style.left =
      Math.min(event.clientX - b.left, host.clientWidth - 235) + "px";
    context.style.top =
      Math.max(
        8,
        Math.min(
          event.clientY - b.top,
          host.clientHeight - context.offsetHeight - 8,
        ),
      ) + "px";
    context.querySelector("button")?.focus();
  };
  map.on("node_contextmenu", (event: MouseEvent) => showContext(event));
  const closeContext = (event: PointerEvent) => {
    if (!context.contains(event.target as Node)) context.hidden = true;
  };
  window.addEventListener("pointerdown", closeContext);
  context.onkeydown = (event) => {
    const buttons = [...context.querySelectorAll("button")];
    if (event.key === "Escape") {
      context.hidden = true;
      canvas.focus();
    } else if (["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[
        (at + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) %
          buttons.length
      ].focus();
    }
  };
  canvas.tabIndex = 0;
  map.on("data_change", changed);
  map.on("view_data_change", changed);
  const resize = new ResizeObserver(() => map.resize());
  resize.observe(canvas);
  return {
    serialize: () =>
      JSON.stringify({ ...map.getData(true), rainbow: rainbow.checked }),
    command: run,
    shortcuts:
      "Tab 子主题；Enter 同级主题；Insert 子主题；Shift+Tab 父主题；F2 编辑；Delete 删除；Ctrl/Cmd+Z 撤销；Ctrl/Cmd+Y 重做。其余键位沿用引擎，详见功能对照表。",
    importFile: async (file) => {
      if (/\.dasb$/i.test(file.name)) {
        const imported = JSON.parse(await readProject(file, "mindmap"));
        map.setFullData(imported);
        rainbow.checked = imported.rainbow !== false;
      } else if (/\.xmind$/i.test(file.name)) {
        const root = await xmind.parseXmindFile(file);
        map.setData(root);
        notice("已导入第一画布；复杂主题、扩展属性及多画布兼容尚需核对。");
      } else {
        const d = JSON.parse(await file.text());
        map.setFullData(d);
        rainbow.checked = d.rainbow !== false;
      }
      layout.value = map.getData(true).layout;
      themeColor.value =
        map.getCustomThemeConfig().backgroundColor || "#ffffff";
      rainbow.onchange!(new Event("change"));
      changed();
    },
    exportFile: async (name, format = "xmind") => {
      if (format === "project") {
        project(
          JSON.stringify({ ...map.getData(true), rainbow: rainbow.checked }),
          name,
          "mindmap",
        );
        return;
      }
      if (format === "xmind") {
        const blob = await xmind.transformToXmind(map.getData(), name);
        download(blob, nameWith(name, "xmind"), "application/zip");
      } else await map.export(format, true, name.replace(/\.[^.]+$/, ""));
    },
    dispose: () => {
      window.removeEventListener("pointerdown", closeContext);
      resize.disconnect();
      window.removeEventListener("keydown", key);
      map.destroy();
    },
  };
};
