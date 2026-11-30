import Dexie, { type Table } from "dexie";
export interface Doc {
  id: string;
  kind: string;
  title: string;
  content: string;
  revision: number;
  updatedAt: number;
  deletedAt?: number;
}
interface Revision {
  documentId: string;
  revision: number;
  content: string;
  createdAt: number;
}
class Database extends Dexie {
  docs!: Table<Doc, string>;
  revisions!: Table<Revision, [string, number]>;
  assets!: Table<
    { documentId: string; name: string; blob: Blob; pending: boolean; editedBlob?: Blob; editedName?: string },
    string
  >;
  constructor() {
    super("dasb-workspace");
    this.version(1).stores({
      docs: "id,kind,updatedAt,deletedAt",
      revisions: "[documentId+revision],documentId",
    });
    this.version(2).stores({ assets: "documentId" });
  }
}
export const db = new Database();
export async function save(doc: Doc, content: string) {
  return db.transaction("rw", db.docs, db.revisions, async () => {
    const stored = await db.docs.get(doc.id);
    if (stored && stored.revision !== doc.revision)
      throw new Error("另一个页面已修改此文档，请导出当前内容后重新打开。");
    const next = {
      ...doc,
      content,
      revision: doc.revision + 1,
      updatedAt: Date.now(),
    };
    if (stored?.deletedAt)
      throw new Error("此文档已被移至回收站，请先恢复或另存副本");
    await db.revisions.put({
      documentId: doc.id,
      revision: next.revision,
      content,
      createdAt: next.updatedAt,
    });
    await db.docs.put(next);
    const stale = await db.revisions
      .where("documentId")
      .equals(doc.id)
      .primaryKeys();
    if (stale.length > 30)
      await db.revisions.bulkDelete(stale.slice(0, stale.length - 30));
    return next;
  });
}
export function download(
  content: BlobPart,
  name: string,
  type = "text/plain;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
