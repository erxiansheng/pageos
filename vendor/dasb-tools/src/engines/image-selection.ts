import { Canvas, FabricImage, FabricObject, Point, util } from "fabric";
import { Selection } from "../vendor/pikado/selection.js";
import { wandMask } from "../vendor/pikado/wand.js";
import { formDialog, field } from "./ui";

/** Fabric integration; mask geometry, feathering and selection algebra come from Pikado. */
export function mountPixelEditing(
  canvas: Canvas,
  area: HTMLElement,
  host: HTMLElement,
  commit: () => void,
  notice: (s: string) => void,
) {
  const selection = new Selection(canvas.width, canvas.height);
  const outline = document.createElement("canvas");
  outline.className = "pixel-selection-overlay";
  canvas.wrapperEl.append(outline);
  let mode = "",
    maskTarget: FabricObject | undefined,
    paintWhite = false,
    maskCanvas: HTMLCanvasElement | undefined,
    clipboard: string | undefined;
  const controls = document.createElement("div");
  controls.className = "pixel-selection-options";
  const combine = document.createElement("select");
  combine.setAttribute("aria-label", "选区运算");
  [
    ["replace", "新选区"],
    ["add", "添加到选区"],
    ["subtract", "从选区减去"],
    ["intersect", "与选区交叉"],
  ].forEach(([value, text]) => combine.add(new Option(text, value)));
  const feather = document.createElement("input");
  feather.type = "number";
  feather.min = "0";
  feather.max = "100";
  feather.value = "0";
  feather.setAttribute("aria-label", "选区羽化半径");
  const hint = document.createElement("span");
  hint.textContent = "Shift 添加 · Alt 减去";
  const tolerance = document.createElement("input");
  tolerance.type = "number";
  tolerance.min = "0";
  tolerance.max = "255";
  tolerance.value = "32";
  tolerance.setAttribute("aria-label", "魔棒容差");
  const contiguous = document.createElement("input");
  contiguous.type = "checkbox";
  contiguous.checked = true;
  controls.append(
    field("模式", combine),
    field("羽化(px)", feather),
    field("容差", tolerance),
    field("连续", contiguous),
    hint,
  );
  host.append(controls);
  function draw() {
    if (selection.width !== canvas.width || selection.height !== canvas.height)
      selection.resize(canvas.width, canvas.height);
    outline.width = canvas.width;
    outline.height = canvas.height;
    const c = outline.getContext("2d")!,
      path = selection.contour();
    if (path) {
      c.strokeStyle = "#fff";
      c.lineWidth = 1.5;
      c.stroke(path);
      c.strokeStyle = "#111";
      c.setLineDash([4, 4]);
      c.stroke(path);
    }
    host.dataset.pixelSelection = selection.active ? "true" : "false";
  }
  canvas.on("after:render", draw);
  async function maskFor(object: FabricObject) {
    const raw = (object as any).pixelMask as string | undefined;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(object.width));
    c.height = Math.max(1, Math.ceil(object.height));
    const context = c.getContext("2d")!;
    context.fillStyle = "white";
    context.fillRect(0, 0, c.width, c.height);
    if (raw) {
      const image = await FabricImage.fromURL(raw);
      context.drawImage(image.getElement(), 0, 0, c.width, c.height);
    }
    return c;
  }
  function applyMask(
    object: FabricObject,
    mask: HTMLCanvasElement,
    save = true,
  ) {
    const alpha = Selection.fromCanvas(mask).toAlphaCanvas();
    const image = new FabricImage(alpha, {
      originX: "center",
      originY: "center",
    });
    image.scaleX = object.width / alpha.width;
    image.scaleY = object.height / alpha.height;
    object.set("clipPath", image);
    object.set("dirty", true);
    (object as any).maskKind = "pixel";
    (object as any).pixelMaskDisabled = false;
    if (save) (object as any).pixelMask = mask.toDataURL("image/png");
    canvas.requestRenderAll();
  }
  function leave() {
    mode = "";
    maskTarget = undefined;
    maskCanvas = undefined;
    canvas.skipTargetFind = false;
    canvas.selection = true;
    canvas.defaultCursor = "default";
    hint.textContent = "Shift 添加 · Alt 减去";
  }
  const pointer = (event: PointerEvent) => {
    if (!mode || event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    canvas.upperCanvasEl.tabIndex = 0;
    canvas.upperCanvasEl.focus({ preventScroll: true });
    const point = (e: PointerEvent) => {
      const b = canvas.upperCanvasEl.getBoundingClientRect();
      return {
        x: ((e.clientX - b.left) * canvas.width) / b.width,
        y: ((e.clientY - b.top) * canvas.height) / b.height,
      };
    };
    const start = point(event),
      base = selection.clone(),
      path = new Path2D();
    path.moveTo(start.x, start.y);
    if (mode === "selection-wand") {
      const raster = canvas.toCanvasElement(),
        data = raster
          .getContext("2d")!
          .getImageData(0, 0, canvas.width, canvas.height);
      const x = Math.floor(start.x),
        y = Math.floor(start.y);
      if (x >= 0 && y >= 0 && x < canvas.width && y < canvas.height)
        selection.combine(
          wandMask(
            data,
            x,
            y,
            Math.min(255, Math.max(0, Number(tolerance.value) || 0)),
            { contiguous: contiguous.checked },
          ),
          event.altKey ? "subtract" : event.shiftKey ? "add" : combine.value,
        );
      if (Number(feather.value) > 0)
        selection.feather(Math.min(100, Number(feather.value)));
      draw();
      commit();
      return;
    }
    let last = start;
    const mask = maskCanvas,
      object = maskTarget;
    const paint = (at: { x: number; y: number }) => {
      if (!mask || !object) return;
      const local = (p: { x: number; y: number }) =>
        util
          .transformPoint(
            new Point(p.x, p.y),
            util.invertTransform(object.calcTransformMatrix()),
          )
          .add(new Point(object.width / 2, object.height / 2));
      const from = local(last),
        to = local(at),
        c = mask.getContext("2d")!;
      c.strokeStyle = paintWhite ? "white" : "black";
      c.lineWidth =
        (Number(host.querySelector<HTMLInputElement>("#brush-size")?.value) ||
          20) / Math.max(0.01, object.scaleX);
      c.lineCap = "round";
      // Clip the brush to the active document-space pixel selection.
      c.save();
      if (selection.active) {
        const clip = selection.contour();
        if (clip) {
          const inverse = util.invertTransform(object.calcTransformMatrix());
          const p = new Path2D();
          p.addPath(clip, new DOMMatrix(inverse).translate(0, 0));
          c.translate(object.width / 2, object.height / 2);
          c.clip(p);
          c.translate(-object.width / 2, -object.height / 2);
        }
      }
      c.beginPath();
      c.moveTo(from.x, from.y);
      c.lineTo(to.x + 0.01, to.y + 0.01);
      c.stroke();
      c.restore();
      applyMask(object, mask, false);
      last = at;
    };
    const update = (at: { x: number; y: number }) => {
      if (mode === "mask-paint") {
        paint(at);
        return;
      }
      let coverage: Uint8ClampedArray;
      if (mode === "selection-lasso") {
        path.lineTo(at.x, at.y);
        coverage = Selection.rasterizePath(path, canvas.width, canvas.height);
      } else if (mode === "selection-ellipse")
        coverage = Selection.ellipseMask(
          (at.x + start.x) / 2,
          (at.y + start.y) / 2,
          Math.abs(at.x - start.x) / 2,
          Math.abs(at.y - start.y) / 2,
          canvas.width,
          canvas.height,
        );
      else
        coverage = Selection.rectMask(
          Math.min(start.x, at.x),
          Math.min(start.y, at.y),
          Math.abs(at.x - start.x),
          Math.abs(at.y - start.y),
          canvas.width,
          canvas.height,
        );
      selection.mask = base.mask ? new Uint8ClampedArray(base.mask) : null;
      selection.combine(
        coverage,
        event.altKey ? "subtract" : event.shiftKey ? "add" : combine.value,
      );
      draw();
    };
    update(start);
    const move = (e: PointerEvent) => update(point(e));
    const up = (e: PointerEvent) => {
      update(point(e));
      window.removeEventListener("pointermove", move);
      if (mode === "mask-paint" && mask && object) {
        applyMask(object, mask);
        commit();
      } else {
        if (Number(feather.value) > 0)
          selection.feather(Math.min(100, Number(feather.value)));
        draw();
        commit();
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  };
  area.addEventListener("pointerdown", pointer, { capture: true });
  async function command(cmd: string): Promise<boolean> {
    if (
      [
        "selection-rect",
        "selection-ellipse",
        "selection-lasso",
        "selection-wand",
      ].includes(cmd)
    ) {
      mode = cmd;
      maskTarget = undefined;
      canvas.isDrawingMode = false;
      canvas.skipTargetFind = true;
      canvas.selection = false;
      canvas.defaultCursor = "crosshair";
      return true;
    }
    if (
      cmd === "select" ||
      [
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
      leave();
      return false;
    }
    if (cmd === "pixel-select-all") {
      selection.selectAll();
      draw();
      commit();
      return true;
    }
    if (cmd === "pixel-deselect") {
      selection.clear();
      draw();
      leave();
      commit();
      return true;
    }
    if (cmd === "selection-invert") {
      selection.invert();
      draw();
      commit();
      return true;
    }
    if (
      cmd === "selection-feather" ||
      cmd === "selection-expand" ||
      cmd === "selection-contract"
    ) {
      const value = await formDialog(host, "修改选区", [
        { key: "amount", label: "半径(px)", type: "number", value: "5" },
      ]);
      if (value) {
        const amount = Math.min(100, Math.max(0, Number(value.amount) || 0));
        if (cmd === "selection-feather") selection.feather(amount);
        else if (cmd === "selection-expand") selection.expand(amount);
        else selection.contract(amount);
        draw();
        commit();
      }
      return true;
    }
    if (cmd.startsWith("pixel-mask-")) {
      const object = canvas.getActiveObject();
      if (
        !object ||
        object instanceof (await import("fabric")).ActiveSelection
      ) {
        notice("请先选择一个图层");
        return true;
      }
      if ((object as any).locked) {
        notice("请先解锁图层");
        return true;
      }
      if (cmd === "pixel-mask-remove") {
        object.set("clipPath", undefined);
        delete (object as any).pixelMask;
        delete (object as any).pixelMaskDisabled;
        delete (object as any).maskKind;
        leave();
        canvas.requestRenderAll();
        commit();
        return true;
      }
      if (cmd === "pixel-mask-toggle") {
        if (!(object as any).pixelMask) {
          notice("该图层没有像素蒙版");
          return true;
        }
        if ((object as any).pixelMaskDisabled)
          applyMask(object, await maskFor(object), false);
        else {
          (object as any).pixelMaskDisabled = true;
          object.set("clipPath", undefined);
          object.set("dirty", true);
          canvas.requestRenderAll();
        }
        leave();
        commit();
        return true;
      }
      if (cmd === "pixel-mask-apply") {
        if (!(object as any).pixelMask) {
          notice("该图层没有像素蒙版");
          return true;
        }
        const { StaticCanvas } = await import("fabric"),
          temp = new StaticCanvas(undefined, {
            width: canvas.width,
            height: canvas.height,
          });
        temp.add(await object.clone());
        temp.renderAll();
        const raster = await FabricImage.fromURL(
          temp.toDataURL({ format: "png", multiplier: 1 }),
        );
        raster.set({ left: 0, top: 0, originX: "left", originY: "top" });
        (raster as any).name = (object as any).name;
        const index = canvas.getObjects().indexOf(object);
        canvas.remove(object);
        canvas.insertAt(index, raster);
        canvas.setActiveObject(raster);
        await temp.dispose();
        leave();
        canvas.requestRenderAll();
        commit();
        return true;
      }
      const mask = await maskFor(object),
        c = mask.getContext("2d")!;
      if (cmd === "pixel-mask-selection") {
        const inverse = util.invertTransform(object.calcTransformMatrix());
        c.clearRect(0, 0, mask.width, mask.height);
        c.fillStyle = "black";
        c.fillRect(0, 0, mask.width, mask.height);
        c.save();
        c.translate(object.width / 2, object.height / 2);
        c.transform(...inverse);
        c.drawImage(selection.toCanvas(), 0, 0);
        c.restore();
      } else if (cmd === "pixel-mask-invert") {
        const data = c.getImageData(0, 0, mask.width, mask.height);
        for (let i = 0; i < data.data.length; i += 4)
          data.data[i] =
            data.data[i + 1] =
            data.data[i + 2] =
              255 - data.data[i];
        c.putImageData(data, 0, 0);
      }
      applyMask(object, mask);
      commit();
      if (cmd === "pixel-mask-paint") {
        mode = "mask-paint";
        maskTarget = object;
        maskCanvas = mask;
        canvas.isDrawingMode = false;
        canvas.skipTargetFind = true;
        canvas.selection = false;
        hint.textContent = "正在编辑像素蒙版 · 黑色隐藏 / 白色显示 · X 切换";
      }
      return true;
    }
    if (["pixel-copy", "pixel-cut", "pixel-delete"].includes(cmd)) {
      const object = canvas.getActiveObject();
      if (!object || (object as any).locked) {
        notice("请先选择一个未锁定图层");
        return true;
      }
      const copy = await object.clone();
      const { StaticCanvas } = await import("fabric");
      const temp = new StaticCanvas(undefined, {
        width: canvas.width,
        height: canvas.height,
      });
      temp.add(copy);
      temp.renderAll();
      const raster = temp.toCanvasElement(),
        c = raster.getContext("2d")!,
        coverage = selection.toAlphaCanvas();
      c.globalCompositeOperation = "destination-in";
      c.drawImage(coverage, 0, 0);
      clipboard = raster.toDataURL();
      if (cmd !== "pixel-copy") {
        temp.renderAll();
        const remaining = temp.toCanvasElement(),
          rc = remaining.getContext("2d")!;
        rc.globalCompositeOperation = "destination-out";
        rc.drawImage(coverage, 0, 0);
        const replacement = await FabricImage.fromURL(remaining.toDataURL());
        replacement.set({ left: 0, top: 0, originX: "left", originY: "top" });
        (replacement as any).name = (object as any).name;
        const index = canvas.getObjects().indexOf(object);
        canvas.remove(object);
        canvas.insertAt(index, replacement);
        canvas.setActiveObject(replacement);
        canvas.requestRenderAll();
        commit();
      }
      await temp.dispose();
      return true;
    }
    if (cmd === "pixel-paste" && clipboard) {
      const image = await FabricImage.fromURL(clipboard);
      image.set({ left: 0, top: 0, originX: "left", originY: "top" });
      (image as any).name = "粘贴的选区";
      canvas.add(image);
      canvas.setActiveObject(image);
      canvas.requestRenderAll();
      commit();
      return true;
    }
    return false;
  }
  return {
    command,
    leave,
    draw,
    selection,
    applyMask,
    maskFor,
    hasMode: () => !!mode,
    swap: () => {
      paintWhite = !paintWhite;
      hint.textContent = paintWhite
        ? "蒙版画笔：白色显示"
        : "蒙版画笔：黑色隐藏";
    },
    serialize: () =>
      selection.active ? selection.toCanvas().toDataURL() : null,
    load: async (value?: string) => {
      leave();
      selection.resize(canvas.width, canvas.height);
      selection.clear();
      if (value) {
        const image = await FabricImage.fromURL(value);
        const c = document.createElement("canvas");
        c.width = canvas.width;
        c.height = canvas.height;
        c.getContext("2d")!.drawImage(image.getElement(), 0, 0);
        selection.set(Selection.fromCanvas(c).mask!);
      }
      draw();
    },
    dispose: () => {
      area.removeEventListener("pointerdown", pointer, true);
      canvas.off("after:render", draw);
      outline.remove();
      controls.remove();
    },
  };
}
