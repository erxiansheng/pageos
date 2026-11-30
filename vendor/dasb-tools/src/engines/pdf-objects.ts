import { PDFDocument, StandardFonts, rgb, BlendMode } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
export type PDFObject = {
  id: string;
  page: number;
  kind: "text" | "image" | "rect" | "ellipse" | "highlight" | "line";
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  size: number;
  color: string;
  opacity: number;
  src?: string;
};
export function normalizePDFObjects(value: unknown): PDFObject[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 2000) throw new Error("编辑对象超过当前限制");
  const ids = new Set<string>();
  return value.map((o: any) => {
    if (
      !["text", "image", "rect", "ellipse", "highlight", "line"].includes(
        o.kind,
      ) ||
      typeof o.id !== "string" ||
      ids.has(o.id) ||
      ![o.x, o.y, o.width, o.height, o.size, o.opacity, o.page].every(
        Number.isFinite,
      ) ||
      o.width <= 0 ||
      o.height <= 0 ||
      o.width > 10000 ||
      o.height > 10000 ||
      o.size < 4 ||
      o.size > 200 ||
      o.opacity < 0 ||
      o.opacity > 1 ||
      o.page < 0 ||
      !Number.isInteger(o.page) ||
      !/^#[a-f\d]{6}$/i.test(o.color)
    )
      throw new Error("PDF编辑对象格式无效");
    if (
      o.kind === "image" &&
      !/^data:image\/(png|jpeg);base64,[A-Za-z\d+/=]+$/.test(o.src || "")
    )
      throw new Error("PDF图片必须来自本地PNG或JPEG");
    ids.add(o.id);
    return { ...o, text: String(o.text || "").slice(0, 10000) };
  });
}
export function pdfColor(hex: string) {
  return rgb(
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  );
}
export async function composePDF(
  base: Uint8Array,
  objects: PDFObject[],
  fontBytes: () => Promise<ArrayBuffer>,
) {
  const doc = await PDFDocument.load(base);
  let latin: any, unicode: any;
  for (const object of normalizePDFObjects(objects)) {
    if (object.page >= doc.getPageCount())
      throw new Error("PDF对象引用的页面不存在");
    const page = doc.getPage(object.page);
    const { x, y, width, height, opacity } = object;
    const color = pdfColor(object.color);
    const bottom = page.getHeight() - y - height;
    if (object.kind === "text") {
      const text = object.text || "";
      let font;
      if (/[^\x00-\x7f]/.test(text)) {
        if (!unicode) {
          doc.registerFontkit(fontkit);
          unicode = await doc.embedFont(await fontBytes(), { subset: true });
        }
        font = unicode;
      } else {
        latin ||= await doc.embedFont(StandardFonts.Helvetica);
        font = latin;
      }
      page.drawText(text, {
        x,
        y: page.getHeight() - y - object.size,
        size: object.size,
        font,
        color,
        opacity,
        lineHeight: object.size * 1.35,
      });
    } else if (object.kind === "image") {
      const data = Uint8Array.from(atob(object.src!.split(",")[1]), (c) =>
        c.charCodeAt(0),
      );
      const image = object.src!.startsWith("data:image/png")
        ? await doc.embedPng(data)
        : await doc.embedJpg(data);
      page.drawImage(image, { x, y: bottom, width, height, opacity });
    } else if (object.kind === "ellipse")
      page.drawEllipse({
        x: x + width / 2,
        y: bottom + height / 2,
        xScale: width / 2,
        yScale: height / 2,
        borderColor: color,
        borderWidth: 2,
        borderOpacity: opacity,
      });
    else if (object.kind === "line")
      page.drawLine({
        start: { x, y: bottom },
        end: { x: x + width, y: bottom },
        thickness: 2,
        color,
        opacity,
      });
    else
      page.drawRectangle({
        x,
        y: bottom,
        width,
        height,
        ...(object.kind === "highlight"
          ? { color, opacity, blendMode: BlendMode.Multiply }
          : { borderColor: color, borderWidth: 2, borderOpacity: opacity }),
      });
  }
  return doc.save();
}
