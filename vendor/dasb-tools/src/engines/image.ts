import {
  Canvas,
  StaticCanvas,
  FabricImage,
  FabricObject,
  Textbox,
  Rect,
  Circle,
  PencilBrush,
  ActiveSelection,
  Group,
  filters,
} from "fabric";
import { readPsd, writePsd } from "ag-psd";
import {
  tools,
  choose,
  dataUrl,
  project,
  readProject,
  nameWith,
  editableTarget,
  type Mount,
} from "./shared";
import { download } from "../store";
import { ribbon, commandButton, field, dropdown, formDialog } from "./ui";
import {
  blendModes,
  toPSDBlend,
  fromPSDBlend,
  imageDimensions,
} from "./image-model";
import { mountPixelEditing } from "./image-selection";
FabricObject.customProperties = [
  "name",
  "locked",
  "maskKind",
  "pixelMask",
  "pixelMaskDisabled",
];
export const mount: Mount = async (ctx) => {
  let color = "#773cf1",
    muted = false,
    busy = false,
    erasing = false;
  let tool = "select",
    zoom = 1,
    spacePan = false,
    clipboard: FabricObject | undefined;
  ctx.host.classList.add("image-engine");
  const past: string[] = [],
    future: string[] = [];
  const stage = document.createElement("div");
  stage.className = "image-stage";
  const area = document.createElement("div");
  area.className = "image-canvas";
  const element = document.createElement("canvas");
  area.append(element);
  const panel = document.createElement("aside");
  panel.className = "layer-panel";
  const toolRail = document.createElement("nav");
  toolRail.className = "image-tool-rail";
  toolRail.setAttribute("aria-label", "图像工具");
  stage.append(toolRail, area, panel);
  const canvas = new Canvas(element, {
    width: 960,
    height: 640,
    backgroundColor: "",
    preserveObjectStacking: true,
  });
  const pixels = mountPixelEditing(
    canvas,
    area,
    ctx.host,
    () => commit(),
    ctx.notice,
  );
  const serialize = () =>
    JSON.stringify({
      width: canvas.width,
      height: canvas.height,
      canvas: canvas.toJSON(),
      pixelSelection: pixels.serialize(),
    });
  const load = async (value: string, preserveActive = false) => {
    const d = JSON.parse(value);
    const activeIndex = preserveActive
      ? canvas.getObjects().indexOf(canvas.getActiveObject()!)
      : -1;
    muted = true;
    try {
      canvas.setDimensions({ width: d.width, height: d.height });
      await canvas.loadFromJSON(d.canvas);
      await pixels.load(d.pixelSelection);
      if (activeIndex >= 0 && canvas.getObjects().length)
        canvas.setActiveObject(
          canvas.getObjects()[
            Math.min(activeIndex, canvas.getObjects().length - 1)
          ],
        );
      canvas.requestRenderAll();
    } finally {
      muted = false;
    }
    layers();
  };
  let last = "";
  const properties = document.createElement("section");
  properties.className = "image-properties";
  properties.innerHTML = "<h3>属性</h3>";
  const layerHeading = document.createElement("div");
  layerHeading.className = "layer-heading";
  layerHeading.innerHTML = "<h3>图层</h3>";
  const layerControls = document.createElement("div");
  layerControls.className = "layer-controls";
  const layerList = document.createElement("div");
  layerList.className = "layer-list";
  layerList.setAttribute("role", "list");
  const layerActions = document.createElement("div");
  layerActions.className = "layer-actions";
  const imageProps: Record<string, HTMLInputElement> = {};
  const changeObject = (fn: (o: any) => void) => {
    const active = canvas.getActiveObject();
    if (!active) return;
    fn(active);
    active.setCoords();
    canvas.requestRenderAll();
    commit();
  };
  for (const [key, label, type] of [
    ["name", "图层名称", "text"],
    ["left", "位置 X", "number"],
    ["top", "位置 Y", "number"],
    ["width", "对象宽度", "number"],
    ["height", "对象高度", "number"],
    ["angle", "旋转角度", "number"],
    ["fill", "填充颜色", "color"],
    ["stroke", "描边颜色", "color"],
    ["strokeWidth", "描边宽度", "number"],
    ["fontSize", "文字字号", "number"],
  ]) {
    const input = document.createElement("input");
    input.type = type;
    input.setAttribute("aria-label", label);
    imageProps[key] = input;
    input.onchange = () =>
      changeObject((o) => {
        if (key === "width" || key === "height") {
          const n = Number(input.value);
          if (n > 0 && n < 10000)
            o.set(key === "width" ? "scaleX" : "scaleY", n / o[key]);
        } else if (type === "number") {
          const n = Number(input.value);
          if (Number.isFinite(n) && Math.abs(n) <= 10000) o.set(key, n);
        } else o.set(key, input.value);
      });
    properties.append(field(label, input));
  }
  const textFont = dropdown(
    "文字字体",
    [
      ["Microsoft YaHei", "微软雅黑"],
      ["SimSun", "宋体"],
      ["Arial", "Arial"],
      ["Times New Roman", "Times New Roman"],
      ["Consolas", "Consolas"],
    ],
    (value) =>
      changeObject((o) => {
        if (o instanceof Textbox) o.set("fontFamily", value);
      }),
  );
  properties.append(field("文字字体", textFont));
  const textControls = document.createElement("div");
  textControls.className = "property-actions";
  for (const [id, label] of [
    ["bold", "文字加粗"],
    ["italic", "文字斜体"],
    ["left", "文字左对齐"],
    ["center", "文字居中"],
    ["right", "文字右对齐"],
  ])
    textControls.append(
      commandButton(
        id,
        label,
        () =>
          changeObject((o) => {
            if (o instanceof Textbox) {
              if (id === "bold")
                o.set(
                  "fontWeight",
                  o.fontWeight === "bold" ? "normal" : "bold",
                );
              else if (id === "italic")
                o.set(
                  "fontStyle",
                  o.fontStyle === "italic" ? "normal" : "italic",
                );
              else o.set("textAlign", id);
            }
          }),
        true,
      ),
    );
  properties.append(textControls);
  const blend = dropdown(
    "混合模式",
    blendModes.map(([value, label]) => [value, label]),
    (value) => changeObject((o) => o.set("globalCompositeOperation", value)),
  );
  layerControls.append(field("混合模式", blend));
  const alpha = document.createElement("input");
  alpha.type = "range";
  alpha.min = "0";
  alpha.max = "1";
  alpha.step = ".01";
  alpha.value = "1";
  alpha.setAttribute("aria-label", "图层不透明度");
  alpha.oninput = () => {
    canvas.getActiveObject()?.set("opacity", Number(alpha.value));
    canvas.requestRenderAll();
  };
  alpha.onchange = () => commit();
  layerControls.append(field("不透明度", alpha));
  panel.append(
    properties,
    layerHeading,
    layerControls,
    layerList,
    layerActions,
  );
  function layers() {
    layerList.replaceChildren();
    [...canvas.getObjects()].reverse().forEach((object: any) => {
      const row = document.createElement("div");
      row.className = "layer-row";
      row.classList.toggle(
        "selected",
        canvas.getActiveObjects().includes(object),
      );
      row.setAttribute("role", "listitem");
      row.draggable = true;
      row.ondragstart = (e) => {
        e.dataTransfer?.setData(
          "text/x-dasb-layer",
          String(canvas.getObjects().indexOf(object)),
        );
      };
      row.ondragover = (e) => e.preventDefault();
      row.ondrop = (e) => {
        e.preventDefault();
        const index = Number(e.dataTransfer?.getData("text/x-dasb-layer"));
        const other = canvas.getObjects()[index];
        if (other && other !== object) {
          canvas.moveObjectTo(other, canvas.getObjects().indexOf(object));
          canvas.requestRenderAll();
          commit();
        }
      };
      const select = document.createElement("button");
      select.className = canvas.getActiveObject() === object ? "selected" : "";
      const thumbnail = document.createElement("img");
      thumbnail.alt = "";
      const wasVisible = object.visible;
      try {
        object.visible = true;
        thumbnail.src = object.toDataURL({
          multiplier: Math.min(
            1,
            36 / Math.max(1, object.getScaledWidth()),
            28 / Math.max(1, object.getScaledHeight()),
          ),
        });
      } catch {
      } finally {
        object.visible = wasVisible;
      }
      select.append(
        thumbnail,
        Object.assign(document.createElement("span"), {
          textContent:
            object.name ||
            object.text ||
            (
              {
                rect: "矩形",
                circle: "椭圆",
                path: "画笔",
                image: "图片",
                group: "图层组",
              } as any
            )[object.type] ||
            object.type,
        }),
      );
      select.setAttribute(
        "aria-label",
        `选择图层 ${object.name || object.text || object.type}`,
      );
      select.onclick = (e) => {
        if (e.shiftKey) {
          const objects = canvas.getActiveObjects();
          const next = objects.includes(object)
            ? objects.filter((o) => o !== object)
            : [...objects, object];
          canvas.discardActiveObject();
          if (next.length > 1)
            canvas.setActiveObject(new ActiveSelection(next, { canvas }));
          else if (next.length) canvas.setActiveObject(next[0]);
        } else canvas.setActiveObject(object);
        canvas.requestRenderAll();
        layers();
      };
      select.ondblclick = () => {
        const name = prompt(
          "图层名称",
          object.name || object.text || object.type,
        );
        if (name !== null) {
          object.name = name.slice(0, 200);
          commit();
        }
      };
      const eye = commandButton(
        object.visible ? "eye" : "hidden",
        object.visible ? "隐藏图层" : "显示图层",
        () => {
          object.visible = !object.visible;
          canvas.requestRenderAll();
          commit();
        },
        true,
      );
      const locked = commandButton(
        object.locked ? "lock" : "unlock",
        object.locked ? "解锁图层" : "锁定图层",
        () => {
          const value = !object.locked;
          object.set({
            locked: value,
            lockMovementX: value,
            lockMovementY: value,
            lockScalingX: value,
            lockScalingY: value,
            lockRotation: value,
            hasControls: !value,
          });
          commit();
        },
        true,
      );
      row.append(eye, select);
      if (object.pixelMask) {
        const mask = document.createElement("button");
        mask.className = "pixel-mask-thumbnail";
        mask.setAttribute("aria-label", "编辑图层像素蒙版 " + object.name);
        const preview = document.createElement("img");
        preview.src = object.pixelMask;
        preview.alt = "像素蒙版";
        mask.append(preview);
        mask.onclick = () => {
          canvas.setActiveObject(object);
          run("pixel-mask-paint");
        };
        row.append(mask);
      }
      row.append(locked);
      layerList.append(row);
    });
    const active: any = canvas.getActiveObject();
    for (const [key, input] of Object.entries(imageProps)) {
      input.disabled = !active;
      let value = active?.[key] ?? "";
      if (key === "width")
        value = active ? Math.round(active.getScaledWidth()) : "";
      if (key === "height")
        value = active ? Math.round(active.getScaledHeight()) : "";
      if (input.type === "color")
        value = /^#[a-f\d]{6}$/i.test(value) ? value : "#000000";
      input.value = String(value);
      if (key === "fontSize") input.disabled = !(active instanceof Textbox);
    }
    textFont.disabled = !(active instanceof Textbox);
    if (active instanceof Textbox) textFont.value = active.fontFamily;
    alpha.disabled = !active;
    alpha.value = String(active?.opacity ?? 1);
    blend.disabled = !active;
    blend.value = active?.globalCompositeOperation || "source-over";
    properties
      .querySelectorAll("button")
      .forEach((b) => (b.disabled = !(active instanceof Textbox)));
  }
  if (ctx.content) await load(ctx.content);
  last = serialize();
  function commit() {
    if (muted) return;
    const value = serialize();
    if (value === last) {
      layers();
      return;
    }
    past.push(last);
    if (past.length > 40) past.shift();
    future.length = 0;
    last = value;
    ctx.changed();
    layers();
    setZoom(zoom);
  }
  for (const event of [
    "object:added",
    "object:modified",
    "object:removed",
    "text:changed",
    "path:created",
  ] as const)
    canvas.on(event, commit);
  canvas.on("selection:created", layers);
  canvas.on("selection:updated", layers);
  canvas.on("selection:cleared", layers);
  const add = (object: FabricObject) => {
    object.set({
      left: 100,
      top: 100,
      fill: color,
      originX: "left",
      originY: "top",
    });
    (object as any).name =
      object instanceof Textbox
        ? "文字"
        : object instanceof Circle
          ? "椭圆"
          : "矩形";
    canvas.add(object);
    canvas.setActiveObject(object);
    canvas.requestRenderAll();
  };
  const importImage = async (file: File) => {
    if (file.size > 30e6) throw new Error("图片不超过30 MB");
    const img = await FabricImage.fromURL(await dataUrl(file));
    img.set({ originX: "left", originY: "top" });
    if ((img.width || 0) * (img.height || 0) > 40e6)
      throw new Error("图像像素超出当前限制");
    if (img.width > 900) img.scaleToWidth(900);
    (img as any).name = file.name;
    canvas.add(img);
    canvas.setActiveObject(img);
    canvas.requestRenderAll();
  };
  let commandQueue = Promise.resolve();
  const run = (cmd: string) => {
    commandQueue = commandQueue
      .then(async () => {
        if (busy) return;
        const active = canvas.getActiveObject();
        if (cmd === "undo" || cmd === "redo") {
          if (busy) return;
          const from = cmd === "undo" ? past : future,
            to = cmd === "undo" ? future : past;
          if (!from.length) return;
          busy = true;
          to.push(last);
          try {
            last = from.pop()!;
            await load(last, true);
            ctx.changed();
          } finally {
            busy = false;
          }
          return;
        }
        if (cmd.startsWith("pixel-") || cmd.startsWith("selection-")) {
          muted = true;
          try {
            await pixels.command(cmd);
          } finally {
            muted = false;
          }
          commit();
          return;
        }
        await pixels.command(cmd);
        if (
          [
            "select",
            "brush",
            "eraser",
            "text",
            "rect",
            "circle",
            "hand",
            "zoom",
            "eyedropper",
          ].includes(cmd)
        ) {
          tool = cmd;
          canvas.selection = cmd === "select";
          canvas.skipTargetFind =
            cmd === "hand" || cmd === "zoom" || cmd === "eyedropper";
          canvas.isDrawingMode = false;
          canvas.defaultCursor =
            cmd === "hand"
              ? "grab"
              : cmd === "zoom"
                ? "zoom-in"
                : cmd === "eyedropper"
                  ? "crosshair"
                  : "default";
          toolRail
            .querySelectorAll("button")
            .forEach((b) =>
              b.setAttribute("aria-pressed", String(b.dataset.command === cmd)),
            );
        }
        if (cmd === "select") canvas.isDrawingMode = false;
        else if (cmd === "brush" || cmd === "eraser") {
          canvas.isDrawingMode = true;
          const brush = new PencilBrush(canvas);
          brush.width =
            Number(
              (ctx.host.querySelector("#brush-size") as HTMLInputElement).value,
            ) || 10;
          brush.color = cmd === "eraser" ? "#000000" : color;
          canvas.freeDrawingBrush = brush;
          erasing = cmd === "eraser";
        } else if (cmd === "text") {
          canvas.isDrawingMode = false;
          add(
            new Textbox("双击编辑文字", {
              width: 300,
              fontSize: 36,
              fontFamily: "sans-serif",
            }),
          );
        } else if (cmd === "rect") {
          canvas.isDrawingMode = false;
          add(new Rect({ width: 220, height: 140, rx: 8, ry: 8 }));
        } else if (cmd === "circle") {
          canvas.isDrawingMode = false;
          add(new Circle({ radius: 80 }));
        } else if (cmd === "delete") {
          muted = true;
          for (const o of canvas.getActiveObjects()) canvas.remove(o);
          canvas.discardActiveObject();
          muted = false;
          commit();
          canvas.requestRenderAll();
        } else if (cmd === "duplicate" && active) {
          const clone = await active.clone();
          clone.set({
            left: (active.left || 0) + 20,
            top: (active.top || 0) + 20,
          });
          canvas.add(clone);
          canvas.setActiveObject(clone);
          canvas.requestRenderAll();
        } else if (cmd === "front" && active) {
          canvas.bringObjectForward(active);
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "top" && active) {
          canvas.bringObjectToFront(active);
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "bottom" && active) {
          canvas.sendObjectToBack(active);
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "deselect") {
          canvas.discardActiveObject();
          canvas.requestRenderAll();
          layers();
        } else if (cmd === "copy" && active) {
          clipboard = await active.clone();
          ctx.notice("已复制所选图层");
        } else if (cmd === "paste" && clipboard) {
          const copy = await clipboard.clone();
          copy.set({ left: copy.left + 20, top: copy.top + 20 });
          canvas.add(copy);
          canvas.setActiveObject(copy);
          canvas.requestRenderAll();
          layers();
        } else if (cmd === "mask-rect" || cmd === "mask-circle") {
          if (active && !(active instanceof ActiveSelection)) {
            const width = active.width * 0.75,
              height = active.height * 0.75;
            const mask =
              cmd === "mask-circle"
                ? new Circle({
                    radius: Math.min(width, height) / 2,
                    originX: "center",
                    originY: "center",
                  })
                : new Rect({
                    width,
                    height,
                    originX: "center",
                    originY: "center",
                  });
            active.set("clipPath", mask);
            (active as any).maskKind = cmd;
            active.dirty = true;
            canvas.requestRenderAll();
            commit();
          }
        } else if (cmd === "mask-remove" && active) {
          active.set("clipPath", undefined);
          (active as any).maskKind = "";
          delete (active as any).pixelMask;
          active.dirty = true;
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "mask-invert" && active?.clipPath) {
          active.clipPath.set("inverted", !active.clipPath.inverted);
          active.dirty = true;
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "merge-layers" || cmd === "flatten") {
          const targets =
            cmd === "flatten"
              ? canvas.getObjects().filter((o) => o.visible)
              : canvas.getActiveObjects();
          if (targets.length < 1) return;
          if (canvas.width * canvas.height > 16e6)
            throw new Error("合并像素超出限制");
          const temp = new StaticCanvas(undefined, {
            width: canvas.width,
            height: canvas.height,
          });
          const selected = canvas.getActiveObject();
          if (selected instanceof ActiveSelection) canvas.discardActiveObject();
          for (const object of canvas
            .getObjects()
            .filter((o) => targets.includes(o))) {
            const copy = await object.clone();
            temp.add(copy);
          }
          temp.renderAll();
          const flat = await FabricImage.fromURL(
            temp.toDataURL({ format: "png", multiplier: 1 }),
          );
          await temp.dispose();
          (flat as any).name = cmd === "flatten" ? "合并可见图层" : "合并图层";
          flat.set({ originX: "left", originY: "top", left: 0, top: 0 });
          const index = Math.max(
            ...targets.map((o) => canvas.getObjects().indexOf(o)),
          );
          muted = true;
          canvas.remove(...targets);
          canvas.add(flat);
          canvas.moveObjectTo(flat, Math.max(0, index - targets.length + 1));
          canvas.setActiveObject(flat);
          muted = false;
          canvas.requestRenderAll();
          commit();
        } else if (
          cmd === "zoom-in" ||
          cmd === "zoom-out" ||
          cmd === "fit" ||
          cmd === "actual"
        ) {
          setZoom(
            cmd === "fit"
              ? Math.min(
                  (area.clientWidth - 50) / canvas.width,
                  (area.clientHeight - 50) / canvas.height,
                )
              : cmd === "actual"
                ? 1
                : zoom * (cmd === "zoom-in" ? 1.2 : 1 / 1.2),
          );
        } else if (cmd === "back" && active) {
          canvas.sendObjectBackwards(active);
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "flip" && active) {
          active.set("flipX", !active.flipX);
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "rotate" && active) {
          active.rotate((active.angle || 0) + 90);
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "group") {
          const a = canvas.getActiveObject();
          if (a instanceof ActiveSelection) {
            const objects = canvas.getActiveObjects();
            muted = true;
            canvas.discardActiveObject();
            canvas.remove(...objects);
            const group = new Group(objects);
            canvas.add(group);
            canvas.setActiveObject(group);
            muted = false;
            canvas.requestRenderAll();
            commit();
          }
        } else if (cmd === "ungroup" && active?.type === "group") {
          muted = true;
          const objects = (active as any).removeAll();
          canvas.remove(active);
          canvas.add(...objects);
          muted = false;
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "grayscale" && active instanceof FabricImage) {
          active.filters.push(new filters.Grayscale());
          active.applyFilters();
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "invert" && active instanceof FabricImage) {
          active.filters.push(new filters.Invert());
          active.applyFilters();
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "clear-filter" && active instanceof FabricImage) {
          active.filters = [];
          active.applyFilters();
          canvas.requestRenderAll();
          commit();
        } else if (cmd === "open-image") {
          const file = await choose("image/png,image/jpeg,image/webp");
          if (file) await importImage(file);
        } else if (cmd === "resize") {
          const values = await formDialog(ctx.host, "画布尺寸", [
            {
              key: "width",
              label: "画布宽度(px)",
              value: String(canvas.width),
              type: "number",
            },
            {
              key: "height",
              label: "画布高度(px)",
              value: String(canvas.height),
              type: "number",
            },
          ]);
          if (!values) return;
          const width = Number(values.width),
            height = Number(values.height);
          canvas.setDimensions(imageDimensions(width, height));
          commit();
        } else if (cmd === "crop") {
          const values = await formDialog(ctx.host, "裁剪画布", [
            { key: "x", label: "裁剪起点 X", value: "0", type: "number" },
            { key: "y", label: "裁剪起点 Y", value: "0", type: "number" },
            {
              key: "width",
              label: "裁剪宽度(px)",
              value: String(canvas.width),
              type: "number",
            },
            {
              key: "height",
              label: "裁剪高度(px)",
              value: String(canvas.height),
              type: "number",
            },
          ]);
          if (!values) return;
          const x = Number(values.x),
            y = Number(values.y),
            w = Number(values.width),
            h = Number(values.height);
          if (
            !Number.isFinite(x) ||
            !Number.isFinite(y) ||
            !Number.isFinite(w) ||
            !Number.isFinite(h) ||
            !Number.isInteger(w) ||
            !Number.isInteger(h) ||
            w < 1 ||
            h < 1 ||
            w * h > 16e6
          )
            throw new Error("裁剪范围无效");
          muted = true;
          canvas
            .getObjects()
            .forEach((o) => o.set({ left: o.left - x, top: o.top - y }));
          canvas.setDimensions({ width: w, height: h });
          muted = false;
          canvas.requestRenderAll();
          commit();
        }
      })
      .catch((e) => {
        muted = false;
        ctx.notice(e.message);
      });
  };
  canvas.on("before:path:created", (e: any) => {
    if (erasing) e.path.set({ globalCompositeOperation: "destination-out" });
  });
  const imageItems: [string, string][] = [
    ["select", "移动 V"],
    ["selection-rect", "矩形选区 M"],
    ["selection-lasso", "套索 L"],
    ["selection-wand", "魔棒 W"],
    ["brush", "画笔 B"],
    ["eraser", "画布橡皮 E"],
    ["text", "文字 T"],
    ["rect", "矩形 U"],
    ["circle", "圆形"],
    ["open-image", "添加图片"],
    ["delete", "删除"],
    ["duplicate", "复制图层"],
    ["front", "上移"],
    ["back", "下移"],
    ["flip", "水平翻转"],
    ["rotate", "旋转"],
    ["group", "组合"],
    ["ungroup", "取消组合"],
    ["grayscale", "灰度"],
    ["invert", "反色"],
    ["clear-filter", "清除滤镜"],
    ["resize", "画布尺寸"],
    ["crop", "裁剪"],
    ["undo", "撤销"],
    ["redo", "重做"],
    ["top", "置于顶层"],
    ["bottom", "置于底层"],
    ["merge-layers", "合并所选图层"],
    ["flatten", "合并可见图层"],
    ["selection-rect", "矩形选区"],
    ["selection-ellipse", "椭圆选区"],
    ["selection-lasso", "套索选区"],
    ["selection-wand", "魔棒选区"],
    ["selection-invert", "反向选区"],
    ["selection-feather", "羽化"],
    ["selection-expand", "扩展选区"],
    ["selection-contract", "收缩选区"],
    ["pixel-deselect", "取消像素选区"],
    ["pixel-mask-selection", "从选区添加蒙版"],
    ["pixel-mask-paint", "画笔编辑蒙版"],
    ["pixel-mask-invert", "反转像素蒙版"],
    ["pixel-mask-remove", "删除像素蒙版"],
    ["pixel-mask-toggle", "启用 / 停用像素蒙版"],
    ["pixel-mask-apply", "应用像素蒙版"],
    ["mask-rect", "矩形蒙版"],
    ["mask-circle", "圆形蒙版"],
    ["mask-invert", "反转蒙版"],
    ["mask-remove", "移除蒙版"],
    ["zoom-in", "放大"],
    ["zoom-out", "缩小"],
    ["fit", "适应窗口"],
    ["actual", "实际像素"],
  ];
  const item = (ids: string[]) =>
    ids.map((id) => imageItems.find((row) => row[0] === id)!);
  const ui = ribbon(
    ctx.host,
    [
      {
        label: "编辑",
        groups: [
          { label: "历史", items: item(["undo", "redo"]) },
          {
            label: "图层操作",
            items: item(["open-image", "duplicate", "delete"]),
          },
        ],
      },
      {
        label: "图像",
        groups: [
          {
            label: "画布与变换",
            items: item(["resize", "crop", "flip", "rotate"]),
          },
        ],
      },
      {
        label: "图层",
        groups: [
          { label: "排列", items: item(["front", "back", "top", "bottom"]) },
          {
            label: "组合与合并",
            items: item(["group", "ungroup", "merge-layers", "flatten"]),
          },
          {
            label: "蒙版",
            items: item([
              "pixel-mask-selection",
              "pixel-mask-paint",
              "pixel-mask-invert",
              "pixel-mask-remove",
              "pixel-mask-toggle",
              "pixel-mask-apply",
              "mask-rect",
              "mask-circle",
              "mask-invert",
              "mask-remove",
            ]),
          },
        ],
      },
      {
        label: "选择",
        groups: [
          {
            label: "建立选区",
            items: item([
              "selection-rect",
              "selection-ellipse",
              "selection-lasso",
              "selection-wand",
            ]),
          },
          {
            label: "修改选区",
            items: item([
              "selection-invert",
              "selection-feather",
              "selection-expand",
              "selection-contract",
              "pixel-deselect",
            ]),
          },
        ],
      },
      {
        label: "滤镜",
        groups: [
          {
            label: "颜色",
            items: item(["grayscale", "invert", "clear-filter"]),
          },
        ],
      },
      {
        label: "视图",
        groups: [
          {
            label: "缩放",
            items: item(["zoom-in", "zoom-out", "fit", "actual"]),
          },
        ],
      },
    ],
    run,
  );
  for (const [id, label] of [
    ...item(["select", "brush", "eraser", "text", "rect", "circle"]),
    ["hand", "抓手 H"],
    ["zoom", "缩放 Z"],
    ["eyedropper", "吸管 I"],
  ])
    toolRail.append(commandButton(id, label, run, true));
  toolRail.querySelector("button")!.setAttribute("aria-pressed", "true");
  for (const [id, label] of item(["group", "duplicate", "mask-rect", "delete"]))
    layerActions.append(commandButton(id, label, run, true));
  const bar = document.createElement("div");
  bar.className = "image-context-bar";
  const picker = document.createElement("input");
  picker.type = "color";
  picker.value = color;
  picker.title = "颜色";
  picker.oninput = () => {
    color = picker.value;
    if (canvas.freeDrawingBrush && !erasing)
      canvas.freeDrawingBrush.color = color;
    const object = canvas.getActiveObject();
    if (object) {
      object.set("fill", color);
      canvas.requestRenderAll();
      commit();
    }
  };
  const size = document.createElement("input");
  size.id = "brush-size";
  size.type = "number";
  size.min = "1";
  size.max = "200";
  size.value = "10";
  size.title = "画笔宽度";
  size.oninput = () => {
    if (canvas.freeDrawingBrush)
      canvas.freeDrawingBrush.width = Math.max(
        1,
        Math.min(200, Number(size.value) || 1),
      );
  };
  bar.append(field("前景色", picker), field("画笔(px)", size));
  bar.append(ctx.host.querySelector(".pixel-selection-options")!);
  const filterControls = document.createElement("div");
  filterControls.className = "image-filter-controls";
  for (const [id, label, min, max, step] of [
    ["brightness", "亮度", -1, 1, 0.05],
    ["contrast", "对比度", -1, 1, 0.05],
    ["saturation", "饱和度", -1, 1, 0.05],
    ["blur", "模糊", 0, 1, 0.05],
  ] as const) {
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = "0";
    input.setAttribute("aria-label", label);
    input.onchange = () => {
      const active = canvas.getActiveObject();
      if (!(active instanceof FabricImage)) {
        ctx.notice("先选择图片图层");
        return;
      }
      const Class = {
        brightness: filters.Brightness,
        contrast: filters.Contrast,
        saturation: filters.Saturation,
        blur: filters.Blur,
      }[id];
      active.filters = active.filters.filter((f) => f.type !== Class.type);
      active.filters.push(new Class({ [id]: Number(input.value) }));
      active.applyFilters();
      canvas.requestRenderAll();
      commit();
    };
    filterControls.append(field(label, input));
  }
  ui.panels[3].append(filterControls);
  const imageStatus = document.createElement("div");
  imageStatus.className = "editor-status";
  const sizeText = document.createElement("span");
  const zoomText = document.createElement("span");
  imageStatus.append(
    sizeText,
    zoomText,
    commandButton("zoom-out", "缩小视图", run, true),
    commandButton("fit", "适应画布视图", run, true),
    commandButton("zoom-in", "放大视图", run, true),
  );
  function setZoom(value: number) {
    zoom = Math.max(0.1, Math.min(4, value));
    canvas.wrapperEl.style.zoom = String(zoom);
    zoomText.textContent = `${Math.round(zoom * 100)}%`;
    sizeText.textContent = `${canvas.width} × ${canvas.height} px · ${canvas.getObjects().length} 个图层`;
  }
  ctx.host.append(bar, stage, imageStatus);
  setZoom(1);
  area.addEventListener(
    "wheel",
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom(zoom * (e.deltaY > 0 ? 0.9 : 1.1));
      }
    },
    { passive: false },
  );
  area.addEventListener(
    "pointerdown",
    (e) => {
      if (tool === "zoom") {
        e.preventDefault();
        e.stopPropagation();
        setZoom(zoom * (e.altKey ? 1 / 1.2 : 1.2));
        return;
      }
      if (tool === "eyedropper") {
        e.preventDefault();
        e.stopPropagation();
        const box = canvas.lowerCanvasEl.getBoundingClientRect();
        const x =
            ((e.clientX - box.left) * canvas.lowerCanvasEl.width) / box.width,
          y =
            ((e.clientY - box.top) * canvas.lowerCanvasEl.height) / box.height;
        try {
          const pixel = canvas.lowerCanvasEl
            .getContext("2d")!
            .getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
          color =
            "#" +
            [...pixel]
              .slice(0, 3)
              .map((n) => n.toString(16).padStart(2, "0"))
              .join("");
          picker.value = color;
          run("select");
        } catch {
          ctx.notice("无法读取该像素");
        }
        return;
      }
      if (tool !== "hand" && !spacePan) return;
      e.preventDefault();
      e.stopPropagation();
      const x = e.clientX,
        y = e.clientY,
        left = area.scrollLeft,
        top = area.scrollTop;
      const move = (event: PointerEvent) => {
        area.scrollLeft = left + x - event.clientX;
        area.scrollTop = top + y - event.clientY;
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up, { once: true });
    },
    { capture: true },
  );
  layers();
  const key = (e: KeyboardEvent) => {
    if (
      editableTarget(e) ||
      (canvas.getActiveObject() as any)?.isEditing ||
      e.isComposing
    )
      return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.code === "Space" && !mod) {
      e.preventDefault();
      spacePan = true;
      canvas.isDrawingMode = false;
      return;
    }
    if (e.key === "Escape") {
      run(
        pixels.hasMode() || pixels.selection.active
          ? "pixel-deselect"
          : "deselect",
      );
      return;
    }
    if (mod && ["+", "=", "-", "0", "1"].includes(e.key)) {
      e.preventDefault();
      run(
        e.key === "0"
          ? "fit"
          : e.key === "1"
            ? "actual"
            : e.key === "-"
              ? "zoom-out"
              : "zoom-in",
      );
      return;
    }
    if (!mod && ["m", "l", "w", "x"].includes(e.key.toLowerCase())) {
      e.preventDefault();
      if (e.key.toLowerCase() === "x") pixels.swap();
      else
        run(
          e.key.toLowerCase() === "w"
            ? "selection-wand"
            : e.key.toLowerCase() === "l"
              ? "selection-lasso"
              : e.shiftKey
                ? "selection-ellipse"
                : "selection-rect",
        );
      return;
    }
    if (mod && e.shiftKey && e.key.toLowerCase() === "i") {
      e.preventDefault();
      run("selection-invert");
      return;
    }
    if (mod && e.altKey && e.key.toLowerCase() === "r") {
      e.preventDefault();
      run("pixel-mask-paint");
      return;
    }
    if (pixels.hasMode() || pixels.selection.active) {
      const shortcut = mod
        ? (
            {
              a: "pixel-select-all",
              d: "pixel-deselect",
              c: "pixel-copy",
              x: "pixel-cut",
              v: "pixel-paste",
            } as any
          )[e.key.toLowerCase()]
        : (
            {
              Delete: "pixel-delete",
              Backspace: "pixel-delete",
              Escape: "pixel-deselect",
            } as any
          )[e.key];
      if (shortcut) {
        e.preventDefault();
        run(shortcut);
        return;
      }
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      canvas.setActiveObject(
        new ActiveSelection(
          canvas.getObjects().filter((o: any) => o.visible && !o.locked),
          { canvas },
        ),
      );
      canvas.requestRenderAll();
      return;
    }
    const cmd = mod
      ? (
          {
            z: e.shiftKey ? "redo" : "undo",
            y: "redo",
            d: "deselect",
            j: "duplicate",
            g: e.shiftKey ? "ungroup" : "group",
            e: e.shiftKey ? "flatten" : "merge-layers",
            c: "copy",
            v: "paste",
            "[": e.shiftKey ? "bottom" : "back",
            "]": e.shiftKey ? "top" : "front",
          } as any
        )[e.key.toLowerCase()]
      : (
          {
            v: "select",
            b: "brush",
            e: "eraser",
            t: "text",
            u: "rect",
            h: "hand",
            z: "zoom",
            i: "eyedropper",
            Delete: "delete",
            Backspace: "delete",
          } as any
        )[e.key];
    if (cmd) {
      e.preventDefault();
      run(cmd);
    } else if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
    ) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      for (const o of canvas.getActiveObjects()) {
        if ((o as any).locked) continue;
        o.set({
          left:
            o.left +
            (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0),
          top:
            o.top +
            (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0),
        });
        o.setCoords();
      }
      canvas.requestRenderAll();
      commit();
    }
  };
  window.addEventListener("keydown", key);
  const keyUp = (e: KeyboardEvent) => {
    if (e.code === "Space") {
      spacePan = false;
      if (tool === "brush" || tool === "eraser") run(tool);
    }
  };
  window.addEventListener("keyup", keyUp);
  return {
    serialize,
    command: run,
    shortcuts:
      "V 移动；M/Shift+M 矩形/椭圆选区；L 套索；W 魔棒；Shift 添加、Alt 减选；Ctrl/Cmd+Shift+I 反选；Ctrl/Cmd+Alt+R 编辑蒙版，X 黑白切换；B 画笔；E 画布橡皮；T 文字；U 矩形；H 抓手；Z 缩放；I 吸管；空格临时抓手；Delete 删除；方向键1px，Shift 10px；Ctrl/Cmd+A 全选、D/Esc 取消选择、J 复制图层、G/Shift+G 组合/取消组合、E/Shift+E 合并所选/可见、C/X/V 复制/剪切/粘贴选区（选区模式）或图层、[/] 调整层级、Shift+[/] 顶/底、0 适应、1 实际像素、+/- 缩放、Z/Shift+Z 撤销重做。",
    importFile: async (file) => {
      if (/\.dasb$/i.test(file.name)) {
        await load(await readProject(file, "image"));
        commit();
      } else if (/\.psd$/i.test(file.name)) {
        const psd = readPsd(await file.arrayBuffer(), {
          useImageData: false,
          totalMemoryLimit: 256 * 1024 * 1024,
        });
        if (psd.width * psd.height > 16e6)
          throw new Error("PSD像素超出当前限制");
        muted = true;
        canvas.clear();
        canvas.setDimensions({ width: psd.width, height: psd.height });
        const addLayers = async (items: any[]) => {
          for (const layer of items) {
            if (layer.children) await addLayers(layer.children);
            else if (layer.canvas) {
              const img = new FabricImage(layer.canvas, {
                originX: "left",
                originY: "top",
                left: layer.left || 0,
                top: layer.top || 0,
                opacity: layer.opacity ?? 1,
                visible: !layer.hidden,
                globalCompositeOperation: fromPSDBlend(
                  layer.blendMode,
                ) as GlobalCompositeOperation,
                lockMovementX: !!layer.protected?.position,
                lockMovementY: !!layer.protected?.position,
              });
              (img as any).name = layer.name;
              (img as any).locked = !!layer.protected?.position;
              if (layer.mask?.canvas) {
                const mask = document.createElement("canvas");
                mask.width = img.width;
                mask.height = img.height;
                const c = mask.getContext("2d")!;
                c.fillStyle = layer.mask.defaultColor === 0 ? "black" : "white";
                c.fillRect(0, 0, mask.width, mask.height);
                c.drawImage(
                  layer.mask.canvas,
                  (layer.mask.left || 0) - (layer.left || 0),
                  (layer.mask.top || 0) - (layer.top || 0),
                );
                pixels.applyMask(img, mask);
                if (layer.mask.disabled) {
                  (img as any).pixelMaskDisabled = true;
                  img.set("clipPath", undefined);
                }
              }
              canvas.add(img);
            }
          }
        };
        if (psd.children?.length) await addLayers(psd.children);
        else if (psd.canvas)
          canvas.add(
            new FabricImage(psd.canvas, { originX: "left", originY: "top" }),
          );
        muted = false;
        canvas.requestRenderAll();
        commit();
        ctx.notice(
          "PSD已按可解码位图层导入；文字/特效/智能对象/复杂蒙版可能被栅格化或不保留。原件已保存。",
        );
      } else await importImage(file);
    },
    exportFile: async (name, format = "png") => {
      if (format === "project") return project(serialize(), name, "image");
      canvas.discardActiveObject();
      canvas.requestRenderAll();
      if (format === "psd") {
        if (
          canvas
            .getObjects()
            .some((o) => o.globalCompositeOperation === "destination-out")
        )
          throw new Error(
            "含画布橡皮的项目请导出PNG或项目备份，PSD擦除图层合成尚未支持",
          );
        if (canvas.width * canvas.height * canvas.getObjects().length > 64e6)
          throw new Error("当前PSD导出像素预算不足，请减少图层或导出PNG");
        const children = [];
        for (const [index, o] of canvas.getObjects().entries()) {
          const temporary = new StaticCanvas(undefined, {
            width: canvas.width,
            height: canvas.height,
          });
          const copy = await o.clone();
          copy.set({
            visible: true,
            opacity: 1,
            globalCompositeOperation: "source-over",
          });
          let maskCanvas: HTMLCanvasElement | undefined;
          if ((o as any).pixelMask && (o as any).maskKind === "pixel") {
            copy.set("clipPath", undefined);
            const mask = await pixels.maskFor(o);
            maskCanvas = document.createElement("canvas");
            maskCanvas.width = canvas.width;
            maskCanvas.height = canvas.height;
            const c = maskCanvas.getContext("2d")!;
            c.fillStyle = "black";
            c.fillRect(0, 0, canvas.width, canvas.height);
            c.transform(...o.calcTransformMatrix());
            c.drawImage(mask, -o.width / 2, -o.height / 2, o.width, o.height);
          }
          temporary.add(copy);
          temporary.renderAll();
          children.push({
            ...(maskCanvas
              ? {
                  mask: {
                    canvas: maskCanvas,
                    left: 0,
                    top: 0,
                    defaultColor: 0,
                    disabled: !!(o as any).pixelMaskDisabled,
                  },
                }
              : {}),
            name: (o as any).name || `图层${index + 1}`,
            canvas: temporary.toCanvasElement(),
            hidden: !o.visible,
            opacity: o.opacity,
            blendMode: toPSDBlend(o.globalCompositeOperation) as any,
            protected: { position: !!(o as any).locked },
          });
          await temporary.dispose();
        }
        const bytes = writePsd({
          width: canvas.width,
          height: canvas.height,
          canvas: canvas.toCanvasElement(),
          children,
        });
        download(bytes, nameWith(name, "psd"), "application/octet-stream");
        ctx.notice("PSD导出为位图层；原生文字/矢量属性请使用项目备份保留。");
      } else {
        if (format === "jpg") {
          const flat = document.createElement("canvas");
          flat.width = canvas.width;
          flat.height = canvas.height;
          const context = flat.getContext("2d")!;
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, flat.width, flat.height);
          context.drawImage(canvas.toCanvasElement(), 0, 0);
          const blob = await new Promise<Blob>((resolve, reject) =>
            flat.toBlob(
              (b) => (b ? resolve(b) : reject(new Error("JPEG生成失败"))),
              "image/jpeg",
              0.95,
            ),
          );
          download(blob, nameWith(name, "jpg"), "image/jpeg");
          return;
        }
        const mime = format === "jpg" ? "jpeg" : format;
        const url = canvas.toDataURL({
          format: mime as any,
          multiplier: 1,
          quality: 0.95,
        });
        const response = await fetch(url);
        download(
          await response.blob(),
          nameWith(name, format),
          `image/${mime}`,
        );
      }
    },
    dispose: () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", keyUp);
      pixels.dispose();
      void canvas.dispose();
    },
  };
};
