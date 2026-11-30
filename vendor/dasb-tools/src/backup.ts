import { db, type Doc } from "./store";
import { base64, unbase64 } from "./engines/shared";
import { validateProjectModel } from "./file-safety";
const kinds = ["markdown", "json", "mindmap", "word", "sheet", "pdf", "image"];
export async function createBackup() {
  const documents = (await db.docs.toArray()).filter((d) =>
    kinds.includes(d.kind),
  );
  const ids = new Set(documents.map((d) => d.id));
  const assets = [];
  for (const asset of await db.assets.toArray())
    if (ids.has(asset.documentId))
      assets.push({
        documentId: asset.documentId,
        name: asset.name,
        type: asset.blob.type,
        data: base64(new Uint8Array(await asset.blob.arrayBuffer())),
        ...(asset.editedBlob ? { editedName: asset.editedName, editedType: asset.editedBlob.type, editedData: base64(new Uint8Array(await asset.editedBlob.arrayBuffer())) } : {}),
      });
  const revisions = (await db.revisions.toArray()).filter((r) =>
    ids.has(r.documentId),
  );
  return JSON.stringify({
    format: "dasb-backup",
    version: 2,
    documents,
    assets,
    revisions,
  });
}
export async function restoreBackup(text: string) {
  if (text.length > 150 * 1024 * 1024)
    throw new Error("备份超过当前150 MB限制");
  const data = JSON.parse(text);
  if (
    !(
      (data.format === "dasb-text-backup" && data.version === 1) ||
      (data.format === "dasb-backup" && data.version === 2)
    ) ||
    !Array.isArray(data.documents)
  )
    throw new Error("不是有效备份");
  if (data.documents.length > 2000) throw new Error("文档数量过多");
  const mapping = new Map<string, string>();
  const documents: Doc[] = data.documents.map((d: any) => {
    if (
      typeof d.id !== "string" ||
      !kinds.includes(d.kind) ||
      typeof d.title !== "string" ||
      typeof d.content !== "string"
    )
      throw new Error("备份内容无效");
    if (mapping.has(d.id)) throw new Error("备份中存在重复文档ID");
    if (!["markdown", "json"].includes(d.kind) && d.content)
      validateProjectModel(JSON.parse(d.content));
    const id = crypto.randomUUID();
    mapping.set(d.id, id);
    return {
      id,
      kind: d.kind,
      title: d.title,
      content: d.content,
      revision: 1,
      updatedAt: Date.now(),
      deletedAt: d.deletedAt ? Date.now() : undefined,
    };
  });
  const assets = (data.assets || []).map((a: any) => {
    if (
      !mapping.has(a.documentId) ||
      typeof a.name !== "string" ||
      typeof a.data !== "string"
    )
      throw new Error("原文件资源无效");
    const bytes = unbase64(a.data);
    if (a.editedData !== undefined && (typeof a.editedData !== "string" || typeof a.editedName !== "string"))
      throw new Error("编辑文件资源无效");
    return {
      documentId: mapping.get(a.documentId)!,
      name: a.name,
      blob: new Blob([bytes as BlobPart], {
        type: typeof a.type === "string" ? a.type : "application/octet-stream",
      }),
      pending: false,
      ...(a.editedData !== undefined ? { editedName: a.editedName, editedBlob: new Blob([unbase64(a.editedData) as BlobPart], { type: typeof a.editedType === "string" ? a.editedType : "application/octet-stream" }) } : {}),
    };
  });
  await db.transaction("rw", db.docs, db.assets, db.revisions, async () => {
    await db.docs.bulkAdd(documents);
    await db.assets.bulkAdd(assets);
    await db.revisions.bulkAdd(
      documents.map((d) => ({
        documentId: d.id,
        revision: 1,
        content: d.content,
        createdAt: d.updatedAt,
      })),
    );
  });
  return documents.length;
}
