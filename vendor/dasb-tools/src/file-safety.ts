/** Inspect ZIP central directory before invoking a format parser. ZIP64 is intentionally rejected. */
export async function inspectOfficeZip(file: Blob) {
  const data = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(data.buffer);
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("不是有效的ZIP文档");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  if (count === 65535 || offset === 0xffffffff || count > 4000)
    throw new Error("文档条目过多或ZIP64格式暂不支持");
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (
      offset + 46 > data.length ||
      view.getUint32(offset, true) !== 0x02014b50
    )
      throw new Error("ZIP目录损坏");
    const flags = view.getUint16(offset + 8, true),
      size = view.getUint32(offset + 24, true),
      nameLen = view.getUint16(offset + 28, true),
      extra = view.getUint16(offset + 30, true),
      comment = view.getUint16(offset + 32, true);
    if (flags & 1) throw new Error("密码保护文档暂不支持");
    if (size === 0xffffffff || size > 64 * 1024 * 1024)
      throw new Error("文档单个资源过大");
    total += size;
    if (total > 128 * 1024 * 1024) throw new Error("文档展开体积超过128 MB");
    const name = new TextDecoder().decode(
      data.subarray(offset + 46, offset + 46 + nameLen),
    );
    if (name.split(/[\\/]/).includes("..") || /^[\\/]/.test(name))
      throw new Error("文档包含不安全的资源路径");
    offset += 46 + nameLen + extra + comment;
  }
}
export function validateProjectModel(value: unknown) {
  let nodes = 0;
  const walk = (v: any, depth: number, key = "") => {
    if (++nodes > 300000 || depth > 100)
      throw new Error("项目内容过大或嵌套过深");
    if (
      typeof v === "string" &&
      /^(src|url|backgroundImage|background_image|pixelMask|pixelSelection)$/i.test(key) &&
      v &&
      !/^data:image\/(png|jpeg|webp);base64,/i.test(v)
    )
      throw new Error("项目包含外部图片或不支持的资源引用，请先改为本地图片");
    if (
      typeof v === "string" &&
      /^(fontFamily|fontSize|baseline|lineHeight|spaceBefore|spaceAfter|firstIndent|leftIndent|color|fillColor|stroke|fill|backgroundColor)$/i.test(
        key,
      ) &&
      /[;{}]|url\s*\(|expression\s*\(|@import/i.test(v)
    )
      throw new Error("项目包含不安全的样式值");
    if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (["__proto__", "constructor", "prototype"].includes(k))
          throw new Error("项目包含无效字段");
        walk(x, depth + 1, k);
      }
    }
  };
  walk(value, 0);
}
