import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {
  PDFDocument,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  degrees,
  rgb,
  StandardFonts,
} from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import {
  base64,
  unbase64,
  tools,
  project,
  readProject,
  nameWith,
  choose,
  type Mount,
} from "./shared";
import { download } from "../store";
import {
  ribbon,
  commandButton,
  field,
  formDialog,
  type DialogField,
} from "./ui";
import { composePDF, normalizePDFObjects, type PDFObject } from "./pdf-objects";
import {
  originalTexts,
  removeOriginalText,
  type OriginalText,
} from "./pdf-original";
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export const mount: Mount = async (ctx) => {
  ctx.host.classList.add("pdf-engine");
  let objects: PDFObject[] = ctx.content
    ? normalizePDFObjects(JSON.parse(ctx.content).objects)
    : [];
  let selected: string | null = null;
  const serialize = () => JSON.stringify({ pdf: base64(bytes), objects });
  const remember = () => {
    history.push(serialize());
    if (history.length > 20) history.shift();
    future.length = 0;
  };
  const restore = (state: string) => {
    const d = JSON.parse(state);
    bytes = unbase64(d.pdf);
    objects = normalizePDFObjects(d.objects);
    selected = null;
  };
  let bytes: Uint8Array = ctx.content
    ? unbase64(JSON.parse(ctx.content).pdf)
    : await (async () => {
        const d = await PDFDocument.create();
        d.addPage([595, 842]);
        return d.save();
      })();
  let current = 0,
    scale = 1,
    renderToken = 0,
    renderTask: any,
    textTask: any;
  let searchInput: HTMLInputElement;
  let busy = false;
  const history: string[] = [];
  const future: string[] = [];
  const status = document.createElement("span");
  const stage = document.createElement("div");
  stage.className = "pdf-stage";
  const canvas = document.createElement("canvas");
  let originalMode = false;
  const originalLayer = document.createElement("div");
  originalLayer.className = "pdf-original-layer";
  const pageView = document.createElement("div");
  pageView.className = "pdf-page";
  const textLayer = document.createElement("div");
  textLayer.className = "pdf-text-layer";
  const overlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  overlay.classList.add("pdf-object-layer");
  overlay.setAttribute("aria-label", "PDF编辑对象");
  pageView.append(canvas, textLayer, originalLayer, overlay);
  stage.append(pageView);
  const rail = document.createElement("aside");
  rail.className = "pdf-page-rail";
  rail.setAttribute("aria-label", "页面导航");
  const inspector = document.createElement("aside");
  inspector.className = "pdf-inspector";
  const body = document.createElement("div");
  body.className = "pdf-body";
  body.append(rail, stage, inspector);
  let viewport: any,
    pageHeight = 842;
  const thumbnailBases = new Map<
    number,
    {
      canvas: HTMLCanvasElement;
      base: ImageData;
      viewport: any;
      height: number;
    }
  >();
  const thumbnailImages = new Map<string, HTMLImageElement>();
  function drawThumbnails() {
    thumbnailBases.forEach((thumb, index) => {
      const context = thumb.canvas.getContext("2d")!;
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.putImageData(thumb.base, 0, 0);
      for (const o of objects.filter((o) => o.page === index)) {
        context.save();
        const m = thumb.viewport.transform;
        context.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
        context.translate(o.x, thumb.height - o.y);
        context.scale(1, -1);
        context.globalAlpha = o.opacity;
        context.fillStyle = context.strokeStyle = o.color;
        context.lineWidth = 2;
        if (o.kind === "text") {
          context.font = `${o.size}px Arial, Microsoft YaHei`;
          context.textBaseline = "top";
          (o.text || "")
            .split("\n")
            .forEach((line, i) => context.fillText(line, 0, i * o.size * 1.35));
        } else if (o.kind === "highlight") {
          context.globalCompositeOperation = "multiply";
          context.fillRect(0, 0, o.width, o.height);
        } else if (o.kind === "rect")
          context.strokeRect(0, 0, o.width, o.height);
        else if (o.kind === "ellipse") {
          context.beginPath();
          context.ellipse(
            o.width / 2,
            o.height / 2,
            o.width / 2,
            o.height / 2,
            0,
            0,
            Math.PI * 2,
          );
          context.stroke();
        } else if (o.kind === "line") {
          context.beginPath();
          context.moveTo(0, o.height);
          context.lineTo(o.width, o.height);
          context.stroke();
        } else if (o.kind === "image" && o.src) {
          let image = thumbnailImages.get(o.src);
          if (!image) {
            image = new Image();
            image.src = o.src;
            image.onload = () => drawThumbnails();
            thumbnailImages.set(o.src, image);
          }
          if (image.complete && image.naturalWidth)
            context.drawImage(image, 0, 0, o.width, o.height);
        }
        context.restore();
      }
    });
  }
  const selectedObject = () => objects.find((o) => o.id === selected);
  const edit = (fn: () => void) => {
    if (busy) return;
    const before = serialize();
    try {
      fn();
      if (before !== serialize()) {
        history.push(before);
        if (history.length > 20) history.shift();
        future.length = 0;
        ctx.changed();
      }
      drawObjects();
    } catch (e) {
      restore(before);
      drawObjects();
      ctx.notice((e as Error).message);
    }
  };
  const inspectorTitle = document.createElement("h3");
  inspectorTitle.textContent = "编辑对象";
  inspector.append(inspectorTitle);
  const inspectorHelp = document.createElement("p");
  inspectorHelp.textContent = "选择新增对象后可修改内容、位置与外观。";
  inspector.append(inspectorHelp);
  const objectText = document.createElement("textarea");
  objectText.setAttribute("aria-label", "对象文字");
  objectText.rows = 4;
  objectText.onchange = () =>
    edit(() => {
      const o = selectedObject();
      if (o?.kind === "text") o.text = objectText.value.slice(0, 10000);
    });
  inspector.append(objectText);
  const props: Record<string, HTMLInputElement> = {};
  for (const [key, title, type] of [
    ["x", "横坐标", "number"],
    ["y", "距顶部", "number"],
    ["width", "宽度", "number"],
    ["height", "高度", "number"],
    ["size", "对象字号", "number"],
    ["color", "对象颜色", "color"],
    ["opacity", "不透明度", "number"],
  ]) {
    const input = document.createElement("input");
    input.type = type;
    if (key === "opacity") {
      input.step = ".05";
      input.min = "0";
      input.max = "1";
    } else if (type === "number") {
      input.step = "1";
      input.min =
        key === "size"
          ? "4"
          : key === "width" || key === "height"
            ? "1"
            : "-10000";
      input.max = key === "size" ? "200" : "10000";
    }
    props[key] = input;
    input.onchange = () =>
      edit(() => {
        const o = selectedObject();
        if (!o) return;
        const value = type === "color" ? input.value : Number(input.value);
        if (typeof value === "number" && !Number.isFinite(value)) return;
        const next = normalizePDFObjects([{ ...o, [key]: value }])[0];
        Object.assign(o, next);
      });
    inspector.append(field(title, input));
  }
  inspector.append(
    commandButton("duplicate", "复制对象", () => run("duplicate-object")),
    commandButton("delete", "删除对象", () => run("delete-object")),
  );
  function drawObjects() {
    if (!viewport) return;
    drawThumbnails();
    overlay.replaceChildren();
    overlay.setAttribute("viewBox", `0 0 ${viewport.width} ${viewport.height}`);
    overlay.style.width = viewport.width + "px";
    overlay.style.height = viewport.height + "px";
    for (const o of objects.filter((o) => o.page === current)) {
      const g = document.createElementNS(
        overlay.namespaceURI,
        "g",
      ) as SVGGElement;
      g.dataset.objectId = o.id;
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute(
        "aria-label",
        o.kind === "text" ? `文字：${o.text}` : `${o.kind} 对象`,
      );
      g.classList.add("pdf-edit-object");
      if (o.id === selected) g.classList.add("selected");
      const [a, b, c, d, e, f] = viewport.transform;
      g.setAttribute(
        "transform",
        `matrix(${a} ${b} ${-c} ${-d} ${a * o.x + c * (pageHeight - o.y) + e} ${b * o.x + d * (pageHeight - o.y) + f})`,
      );
      const node = (
        tag: string,
        attributes: Record<string, string | number>,
      ) => {
        const n = document.createElementNS(overlay.namespaceURI, tag);
        for (const [k, v] of Object.entries(attributes))
          n.setAttribute(k, String(v));
        return n;
      };
      const hit = node("rect", {
        width: o.width,
        height: o.height,
        fill: "transparent",
        stroke: o.id === selected ? "#e34465" : "transparent",
        "stroke-width": o.id === selected ? 1.5 : 0,
        "stroke-dasharray": "4 3",
      });
      g.append(hit);
      let visual: Element;
      if (o.kind === "text") {
        visual = node("text", {
          x: 0,
          y: o.size,
          "font-size": o.size,
          fill: o.color,
          "font-family": "Arial, Microsoft YaHei, sans-serif",
          opacity: o.opacity,
        });
        const lines = (o.text || "").split("\n");
        lines.forEach((line, i) => {
          const span = node("tspan", { x: 0, dy: i ? o.size * 1.35 : 0 });
          span.textContent = line;
          visual.append(span);
        });
      } else if (o.kind === "image") {
        visual = node("image", {
          width: o.width,
          height: o.height,
          href: o.src || "",
          opacity: o.opacity,
        });
      } else if (o.kind === "ellipse")
        visual = node("ellipse", {
          cx: o.width / 2,
          cy: o.height / 2,
          rx: o.width / 2,
          ry: o.height / 2,
          fill: "none",
          stroke: o.color,
          "stroke-width": 2,
          opacity: o.opacity,
        });
      else if (o.kind === "line")
        visual = node("line", {
          x1: 0,
          y1: o.height,
          x2: o.width,
          y2: o.height,
          stroke: o.color,
          "stroke-width": 2,
          opacity: o.opacity,
        });
      else
        visual = node("rect", {
          width: o.width,
          height: o.height,
          fill: o.kind === "highlight" ? o.color : "none",
          stroke: o.kind === "highlight" ? "none" : o.color,
          "stroke-width": 2,
          opacity: o.opacity,
        });
      visual.setAttribute("pointer-events", "none");
      g.append(visual);
      overlay.append(g);
      const query = searchInput?.value.trim();
      if (query && o.text?.includes(query)) g.classList.add("search-match");
      g.onkeydown = (e) => {
        if (e.key === "Enter") {
          selected = o.id;
          drawObjects();
        }
      };
      g.onpointerdown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        g.focus();
        selected = o.id;
        remember();
        drawObjects();
        const start = viewport.convertToPdfPoint(
          e.clientX - pageView.getBoundingClientRect().left,
          e.clientY - pageView.getBoundingClientRect().top,
        );
        const x = o.x,
          y = o.y;
        const move = (event: PointerEvent) => {
          const at = viewport.convertToPdfPoint(
            event.clientX - pageView.getBoundingClientRect().left,
            event.clientY - pageView.getBoundingClientRect().top,
          );
          o.x = x + at[0] - start[0];
          o.y = y - at[1] + start[1];
          drawObjects();
        };
        const up = () => {
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          ctx.changed();
        };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up, { once: true });
      };
    }
    const o = selectedObject();
    objectText.disabled = o?.kind !== "text";
    objectText.value = o?.text || "";
    for (const [k, input] of Object.entries(props)) {
      input.disabled = !o;
      input.value = String(o ? (o as any)[k] : k === "color" ? "#202b44" : "");
    }
    inspector.querySelectorAll("button").forEach((b) => (b.disabled = !o));
    inspectorHelp.textContent = o
      ? "拖动对象移动；在此修改属性。"
      : "选择新增对象后可修改内容、位置与外观。";
  }
  const newObject = (kind: PDFObject["kind"], patch: Partial<PDFObject> = {}) =>
    edit(() => {
      const o: PDFObject = {
        id: crypto.randomUUID(),
        page: current,
        kind,
        x: 50,
        y: 50,
        width: kind === "text" ? 300 : 180,
        height: kind === "text" ? 45 : 80,
        size: 18,
        color: kind === "highlight" ? "#ffdc55" : "#24304a",
        opacity: kind === "highlight" ? 0.35 : 1,
        ...patch,
      };
      objects.push(o);
      selected = o.id;
    });
  async function editOriginal(item: OriginalText) {
    if (busy) return;
    const values = await formDialog(
      ctx.host,
      "编辑原有文字",
      [
        { key: "text", label: "原有文字", value: item.text },
        {
          key: "size",
          label: "原文字字号",
          type: "number",
          value: String(item.size),
        },
      ],
      "替换文字使用通用字体，字形和宽度可能变化，请核对版面。",
    );
    if (
      !values ||
      (values.text === item.text && Number(values.size) === item.size)
    )
      return;
    const size = Number(values.size);
    if (!Number.isFinite(size) || size < 1 || size > 500)
      throw new Error("字号应为 1–500");
    const before = serialize();
    busy = true;
    ctx.host.dataset.busy = "true";
    try {
      const removed = await removeOriginalText(bytes, current, item.index);
      const doc = await PDFDocument.load(removed),
        page = doc.getPage(current);
      if (values.text) {
        let font;
        if (/[^\x00-\x7f]/.test(values.text)) {
          doc.registerFontkit(fontkit);
          const response = await fetch("/fonts/NotoSansSC-Regular.ttf");
          if (!response.ok) throw new Error("本地字体加载失败");
          font = await doc.embedFont(await response.arrayBuffer(), {
            subset: true,
          });
        } else font = await doc.embedFont(StandardFonts.Helvetica);
        const [a, b, , , x, y] = item.matrix;
        const color = rgb(
          ...([1, 3, 5].map(
            (n) => parseInt(item.color.slice(n, n + 2), 16) / 255,
          ) as [number, number, number]),
        );
        page.drawText(values.text, {
          x,
          y,
          size: size * Math.hypot(a, b),
          font,
          color,
          rotate: degrees((Math.atan2(b, a) * 180) / Math.PI),
        });
      }
      bytes = await doc.save();
      history.push(before);
      future.length = 0;
      ctx.changed();
      await render();
    } catch (error) {
      restore(before);
      throw error;
    } finally {
      busy = false;
      ctx.host.dataset.busy = "false";
    }
  }
  const render = async () => {
    const token = ++renderToken;
    renderTask?.cancel();
    textTask?.cancel();
    const loading = pdfjs.getDocument({
      data: bytes.slice(),
      cMapUrl: "/pdf-assets/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "/pdf-assets/standard_fonts/",
    });
    const pdfDocument = await loading.promise;
    try {
      current = Math.max(0, Math.min(current, pdfDocument.numPages - 1));
      const page = await pdfDocument.getPage(current + 1);
      if (token !== renderToken) return;
      viewport = page.getViewport({ scale });
      pageHeight = page.view[3] - page.view[1];
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      renderTask = page.render({
        canvas,
        canvasContext: canvas.getContext("2d")!,
        viewport,
      });
      await renderTask.promise;
      textLayer.replaceChildren();
      pageView.style.width = viewport.width + "px";
      pageView.style.height = viewport.height + "px";
      textLayer.style.setProperty("--total-scale-factor", String(scale));
      textTask = new pdfjs.TextLayer({
        textContentSource: await page.getTextContent(),
        container: textLayer,
        viewport,
      });
      await textTask.render();
      drawObjects();
      originalLayer.replaceChildren();
      originalLayer.hidden = !originalMode;
      if (originalMode) {
        const texts = await originalTexts(bytes, current);
        if (token !== renderToken) return;
        for (const item of texts) {
          const [a, b, c, d, e, f] = viewport.transform;
          const [left, bottom, right, top] = item.bounds;
          const x1 = a * left + c * bottom + e,
            y1 = b * left + d * bottom + f,
            x2 = a * right + c * top + e,
            y2 = b * right + d * top + f;
          const button = document.createElement("button");
          button.className = "pdf-original-text";
          button.setAttribute("aria-label", "编辑原文 " + item.text);
          button.title = item.text;
          Object.assign(button.style, {
            left: Math.min(x1, x2) + "px",
            top: Math.min(y1, y2) + "px",
            width: Math.max(8, Math.abs(x2 - x1)) + "px",
            height: Math.max(12, Math.abs(y2 - y1)) + "px",
          });
          button.onclick = () =>
            void editOriginal(item).catch((error) => ctx.notice(error.message));
          originalLayer.append(button);
        }
        if (!texts.length)
          ctx.notice("当前页没有可直接编辑的文字对象；扫描图片需先识别文字。");
      }
      rail.replaceChildren(
        Object.assign(document.createElement("h3"), { textContent: "页面" }),
      );
      thumbnailBases.clear();
      for (let i = 0; i < pdfDocument.numPages; i++) {
        const button = document.createElement("button");
        button.className = "pdf-thumbnail" + (i === current ? " active" : "");
        button.setAttribute("aria-label", `第${i + 1}页`);
        button.textContent = String(i + 1);
        button.onclick = () => {
          current = i;
          selected = null;
          void render().catch((e) => ctx.notice(e.message));
        };
        rail.append(button);
        if (Math.abs(i - current) <= 2) {
          const thumbnail = document.createElement("canvas");
          button.prepend(thumbnail);
          const p = await pdfDocument.getPage(i + 1);
          const v = p.getViewport({ scale: 100 / (p.view[2] - p.view[0]) });
          thumbnail.width = v.width;
          thumbnail.height = v.height;
          await p.render({
            canvas: thumbnail,
            canvasContext: thumbnail.getContext("2d")!,
            viewport: v,
          }).promise;
          thumbnailBases.set(i, {
            canvas: thumbnail,
            base: thumbnail
              .getContext("2d")!
              .getImageData(0, 0, thumbnail.width, thumbnail.height),
            viewport: v,
            height: p.view[3],
          });
        }
      }
      drawThumbnails();
      const query = searchInput?.value.trim();
      if (query)
        textLayer.querySelectorAll("span").forEach((span) => {
          if (span.textContent?.includes(query))
            span.classList.add("search-match");
        });
      if (token === renderToken)
        status.textContent = `第 ${current + 1} / ${pdfDocument.numPages} 页 · ${Math.round(scale * 100)}%`;
    } finally {
      await loading.destroy();
    }
  };
  const mutate = async (
    operation: (doc: PDFDocument) => Promise<void> | void,
  ) => {
    if (busy) throw new Error("上一项 PDF 操作尚未完成，请稍后再试");
    busy = true;
    ctx.host.dataset.busy = "true";
    ctx.host
      .querySelectorAll<HTMLButtonElement>(".engine-toolbar button")
      .forEach((b) => (b.disabled = true));
    const before = serialize();
    try {
      const doc = await PDFDocument.load(bytes);
      await operation(doc);
      history.push(before);
      if (history.length > 20) history.shift();
      future.length = 0;
      bytes = await doc.save();
      ctx.changed();
      await render();
    } catch (e) {
      restore(before);
      throw e;
    } finally {
      busy = false;
      ctx.host.dataset.busy = "false";
      ctx.host
        .querySelectorAll<HTMLButtonElement>(".engine-toolbar button")
        .forEach((b) => (b.disabled = false));
    }
  };
  const run = (cmd: string) => {
    void (async () => {
      if (busy) throw new Error("PDF操作尚未完成，请稍后再试");
      if (cmd === "original-text") {
        originalMode = !originalMode;
        await render();
      } else if (cmd === "search") {
        const query = searchInput.value.trim();
        if (!query) return;
        const loading = pdfjs.getDocument({
          data: bytes.slice(),
          cMapUrl: "/pdf-assets/cmaps/",
          cMapPacked: true,
        });
        const d = await loading.promise;
        let found = false;
        for (let n = 0; n < d.numPages; n++) {
          const index = (current + n) % d.numPages;
          if (
            objects.some((o) => o.page === index && o.text?.includes(query))
          ) {
            current = index;
            found = true;
            break;
          }
          const text = await (await d.getPage(index + 1)).getTextContent();
          if (
            text.items.some((item) => "str" in item && item.str.includes(query))
          ) {
            current = index;
            found = true;
            break;
          }
        }
        await loading.destroy();
        if (found) await render();
        else ctx.notice("没有找到匹配文字");
      } else if (cmd === "prev") {
        current--;
        selected = null;
        await render();
      } else if (cmd === "fit") {
        scale = Math.max(
          0.25,
          Math.min(3, (stage.clientWidth - 48) / (viewport.width / scale)),
        );
        await render();
      } else if (cmd === "delete-object") {
        edit(() => {
          objects = objects.filter((o) => o.id !== selected);
          selected = null;
        });
      } else if (cmd === "duplicate-object") {
        const o = selectedObject();
        if (o)
          newObject(o.kind, {
            ...o,
            id: crypto.randomUUID(),
            x: o.x + 16,
            y: o.y + 16,
          });
      } else if (["rect", "ellipse", "highlight", "line"].includes(cmd)) {
        newObject(cmd as PDFObject["kind"]);
      } else if (cmd === "next") {
        current++;
        selected = null;
        await render();
      } else if (cmd === "zoom-in" || cmd === "zoom-out") {
        scale = Math.max(
          0.25,
          Math.min(3, scale + (cmd === "zoom-in" ? 0.25 : -0.25)),
        );
        await render();
      } else if (cmd === "rotate")
        await mutate((d) => {
          const p = d.getPage(current);
          p.setRotation(degrees(p.getRotation().angle + 90));
        });
      else if (cmd === "delete")
        await mutate((d) => {
          if (d.getPageCount() < 2) throw new Error("至少保留一页");
          d.removePage(current);
          objects = objects
            .filter((o) => o.page !== current)
            .map((o) => ({
              ...o,
              page: o.page > current ? o.page - 1 : o.page,
            }));
          selected = null;
        });
      else if (cmd === "duplicate")
        await mutate(async (d) => {
          const [page] = await d.copyPages(d, [current]);
          d.insertPage(current + 1, page);
          objects = objects.flatMap((o) =>
            o.page === current
              ? [o, { ...o, id: crypto.randomUUID(), page: current + 1 }]
              : [{ ...o, page: o.page > current ? o.page + 1 : o.page }],
          );
        });
      else if (cmd === "move-prev")
        await mutate(async (d) => {
          if (current === 0) return;
          const [page] = await d.copyPages(d, [current]);
          d.removePage(current);
          d.insertPage(--current, page);
          objects.forEach((o) => {
            if (o.page === current + 1) o.page = current;
            else if (o.page === current) o.page++;
          });
        });
      else if (cmd === "move-next")
        await mutate(async (d) => {
          if (current === d.getPageCount() - 1) return;
          const [page] = await d.copyPages(d, [current]);
          d.removePage(current);
          d.insertPage(++current, page);
          objects.forEach((o) => {
            if (o.page === current - 1) o.page = current;
            else if (o.page === current) o.page--;
          });
        });
      else if (cmd === "add-page")
        await mutate((d) => {
          d.addPage([595, 842]);
          current = d.getPageCount() - 1;
        });
      else if (cmd === "text") {
        const text = (ctx.host.querySelector("#pdf-text") as HTMLInputElement)
          .value;
        if (!text) return;
        {
          const x = Number(
            (ctx.host.querySelector("#pdf-x") as HTMLInputElement).value,
          );
          const y = Number(
            (ctx.host.querySelector("#pdf-y") as HTMLInputElement).value,
          );
          const size = Number(
            (ctx.host.querySelector("#pdf-size") as HTMLInputElement).value,
          );
          if (
            !Number.isFinite(x) ||
            !Number.isFinite(y) ||
            size < 4 ||
            size > 200
          )
            throw new Error("请输入有效的位置与字号");
          newObject("text", {
            text,
            x,
            y,
            size,
            width: Math.max(180, text.length * size),
            height: size * 1.4,
          });
        }
      } else if (cmd === "image") {
        const file = await choose("image/png,image/jpeg");
        if (file) {
          if (file.size > 10e6) throw new Error("图片不超过10MB");
          const bitmap = await createImageBitmap(file);
          const ratio = Math.min(1, 300 / bitmap.width, 300 / bitmap.height);
          const { dataUrl } = await import("./shared");
          newObject("image", {
            src: await dataUrl(file),
            width: bitmap.width * ratio,
            height: bitmap.height * ratio,
          });
          bitmap.close();
        }
      } else if (cmd === "merge") {
        const f = await choose(".pdf");
        if (f)
          await mutate(async (d) => {
            const source = await PDFDocument.load(await f.arrayBuffer());
            for (const p of await d.copyPages(source, source.getPageIndices()))
              d.addPage(p);
          });
      } else if (cmd === "form")
        await mutate(async (d) => {
          const form = d.getForm();
          const fields = form.getFields();
          if (!fields.length) throw new Error("当前文件没有可填写的表单字段");
          const inputs: DialogField[] = fields.flatMap(
            (field, index): DialogField[] => {
              const key = String(index),
                label = field.getName();
              if (field.isReadOnly()) return [];
              if (field instanceof PDFTextField)
                return [{ key, label, value: field.getText() || "" }];
              if (field instanceof PDFCheckBox)
                return [
                  {
                    key,
                    label,
                    value: String(field.isChecked()),
                    type: "checkbox",
                  },
                ];
              if (
                field instanceof PDFDropdown ||
                field instanceof PDFOptionList ||
                field instanceof PDFRadioGroup
              ) {
                const selected = field.getSelected();
                return [
                  {
                    key,
                    label,
                    value: Array.isArray(selected)
                      ? selected[0] || ""
                      : selected || "",
                    type: "select",
                    options: field.getOptions(),
                  },
                ];
              }
              return [];
            },
          );
          if (!inputs.length)
            throw new Error("此文件没有支持填写的字段，或字段均为只读");
          const values = await formDialog(ctx.host, "填写 PDF 表单", inputs);
          if (!values) return;
          for (const [index, field] of fields.entries()) {
            if (values[String(index)] === undefined) continue;
            const name = field.getName();
            if (field instanceof PDFTextField) {
              field.setText(values[String(index)]);
            } else if (field instanceof PDFCheckBox) {
              const value = values[String(index)] === "true";
              value ? field.check() : field.uncheck();
            } else if (
              field instanceof PDFDropdown ||
              field instanceof PDFOptionList ||
              field instanceof PDFRadioGroup
            ) {
              const options = field.getOptions();
              const value = values[String(index)];
              if (options.includes(value)) field.select(value);
            }
          }
          if (
            fields.some(
              (field) =>
                field instanceof PDFTextField &&
                /[^\x00-\x7f]/.test(field.getText() || ""),
            )
          ) {
            d.registerFontkit(fontkit);
            const response = await fetch("/fonts/NotoSansSC-Regular.ttf");
            if (!response.ok) throw new Error("本地字体加载失败");
            form.updateFieldAppearances(
              await d.embedFont(await response.arrayBuffer(), { subset: true }),
            );
          }
        });
      else if (cmd === "undo" && history.length) {
        future.push(serialize());
        restore(history.pop()!);
        ctx.changed();
        await render();
      } else if (cmd === "redo" && future.length) {
        history.push(serialize());
        restore(future.pop()!);
        ctx.changed();
        await render();
      }
    })().catch((e) => ctx.notice(e.message));
  };
  const toolbarItems: [string, string][] = [
    ["original-text", "编辑原文"],
    ["prev", "上一页"],
    ["next", "下一页"],
    ["zoom-in", "放大"],
    ["zoom-out", "缩小"],
    ["rotate", "旋转"],
    ["move-prev", "前移"],
    ["move-next", "后移"],
    ["duplicate", "复制页"],
    ["add-page", "加页"],
    ["delete", "删页"],
    ["merge", "合并文件"],
    ["image", "添加图片"],
    ["form", "填写表单"],
    ["undo", "撤销"],
    ["redo", "重做"],
    ["fit", "适合宽度"],
    ["rect", "矩形标注"],
    ["ellipse", "椭圆标注"],
    ["highlight", "高亮区域"],
    ["line", "直线标注"],
  ];
  const item = (ids: string[]) =>
    ids.map((id) => toolbarItems.find((i) => i[0] === id)!);
  const ui = ribbon(
    ctx.host,
    [
      {
        label: "编辑",
        groups: [
          { label: "历史", items: item(["undo", "redo"]) },
          {
            label: "添加对象",
            items: item(["image", "rect", "ellipse", "highlight", "line"]),
          },
          { label: "正文与表单", items: item(["original-text", "form"]) },
        ],
      },
      {
        label: "页面",
        groups: [
          {
            label: "页面整理",
            items: item([
              "rotate",
              "move-prev",
              "move-next",
              "duplicate",
              "add-page",
              "delete",
              "merge",
            ]),
          },
        ],
      },
      {
        label: "阅读",
        groups: [
          {
            label: "阅读与缩放",
            items: item(["prev", "next", "zoom-in", "zoom-out", "fit"]),
          },
        ],
      },
    ],
    run,
  );
  const bar = ui.root.querySelector(".ribbon-body")!;
  const searchbar = document.createElement("div");
  searchbar.className = "engine-toolbar";
  searchInput = document.createElement("input");
  searchInput.placeholder = "查找PDF文字";
  searchInput.setAttribute("aria-label", "查找PDF文字");
  const searchButton = document.createElement("button");
  searchButton.textContent = "查找";
  searchButton.onclick = () => run("search");
  searchInput.onkeydown = (e) => {
    if (e.key === "Enter") run("search");
  };
  searchbar.append(searchInput, searchButton);
  ctx.host.append(searchbar);
  const textbar = document.createElement("div");
  textbar.className = "engine-toolbar";
  textbar.innerHTML =
    '<label>新增文字 <input id="pdf-text" aria-label="PDF新增文字" placeholder="输入要添加的文字"></label><label>X <input id="pdf-x" type="number" value="50" aria-label="文字横坐标"></label><label>距顶部 <input id="pdf-y" type="number" value="50" aria-label="文字纵坐标"></label><label>字号 <input id="pdf-size" type="number" min="4" max="200" value="18"></label><button data-pdf-add>添加文字</button>';
  textbar
    .querySelector("[data-pdf-add]")!
    .addEventListener("click", () => run("text"));
  ui.panels[0].append(textbar);
  const bottom = document.createElement("div");
  bottom.className = "editor-status";
  bottom.append(
    status,
    commandButton("prev", "上一页", run),
    commandButton("next", "下一页", run),
    commandButton("zoom-out", "缩小", run),
    commandButton("zoom-in", "放大", run),
  );
  ctx.host.append(body, bottom);
  ctx.host.dataset.busy = "false";
  await render();
  const key = (e: KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      searchInput.focus();
      return;
    }
    if (
      (e.target as HTMLElement).closest("input,textarea,select") ||
      e.isComposing
    )
      return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      run(e.shiftKey ? "redo" : "undo");
    }
    if (e.key === "PageDown") {
      e.preventDefault();
      run("next");
    }
    if (e.key === "PageUp") {
      e.preventDefault();
      run("prev");
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      run("redo");
    }
    if (mod && ["+", "=", "-", "0"].includes(e.key)) {
      e.preventDefault();
      run(e.key === "0" ? "fit" : e.key === "-" ? "zoom-out" : "zoom-in");
    }
    if (mod && e.key.toLowerCase() === "d" && selected) {
      e.preventDefault();
      run("duplicate-object");
    }
    if (e.key === "Escape") {
      selected = null;
      drawObjects();
    }
    if (["Delete", "Backspace"].includes(e.key) && selected) {
      e.preventDefault();
      run("delete-object");
    }
    if (e.key.startsWith("Arrow") && selected) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      edit(() => {
        const o = selectedObject()!;
        o.x +=
          e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
        o.y += e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
      });
    }
  };
  window.addEventListener("keydown", key);
  return {
    serialize,
    command: run,
    shortcuts:
      "PageUp/PageDown 上下页；Ctrl/Cmd+F 查找；Z/Shift+Z 或 Y 撤销重做；+/- 缩放；0 适合宽度；D 复制所选对象；Delete 删除对象；方向键移动，Shift 加速；Esc 取消选择。项目备份保留新增对象的编辑属性。",
    importFile: async (file) => {
      const next = /\.dasb$/i.test(file.name)
        ? unbase64(JSON.parse(await readProject(file, "pdf")).pdf)
        : new Uint8Array(await file.arrayBuffer());
      const check = await PDFDocument.load(next);
      if (!check.getPageCount()) throw new Error("PDF没有页面");
      history.length = 0;
      future.length = 0;
      bytes = next;
      objects = /\.dasb$/i.test(file.name)
        ? normalizePDFObjects(
            JSON.parse(await readProject(file, "pdf")).objects,
          )
        : [];
      selected = null;
      current = 0;
      ctx.changed();
      await render();
      ctx.notice("已打开 PDF。编辑可能使原数字签名失效；原文件已保留。");
    },
    exportFile: async (name, format = "pdf") => {
      if (format === "project") project(serialize(), name, "pdf");
      else {
        if (busy) throw new Error("PDF操作尚未完成");
        const output = await composePDF(bytes, objects, async () => {
          const response = await fetch("/fonts/NotoSansSC-Regular.ttf");
          if (!response.ok) throw new Error("本地中文字体加载失败");
          return response.arrayBuffer();
        });
        download(output as BlobPart, nameWith(name, "pdf"), "application/pdf");
      }
    },
    dispose: () => {
      window.removeEventListener("keydown", key);
      renderTask?.cancel();
      textTask?.cancel();
      renderToken++;
    },
  };
};
