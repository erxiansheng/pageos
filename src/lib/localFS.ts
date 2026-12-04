// Keep the existing IndexedDB so upgrading preserves local files.
import type { FSMeta } from '@/types/fs.types';

export interface FileRecord {
  meta: FSMeta;
  revision: string;
  deleted?: true;
}

interface LocalRecord extends FileRecord {
  base?: string;
  system?: true;
}

export interface RemoteFile extends FileRecord {
  content?: string;
}

const ROOTS = ['Desktop', 'Documents', 'Pictures', 'Music', 'Videos', 'Downloads', 'Recycle Bin'];
const ENCODER = new TextEncoder();
let database: Promise<IDBDatabase> | undefined;

function openDatabase() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('pageos-files', 1);
    request.onupgradeneeded = () => {
      const meta = request.result.createObjectStore('meta', { keyPath: 'meta.uuid' });
      meta.createIndex('parent', 'meta.parent');
      request.result.createObjectStore('content');
      for (const name of ROOTS) {
        const uuid = `dasbos-root:${name}`;
        meta.put({ meta: { uuid, name, type: 'directory', parent: '/', size: 0, mimeType: 'inode/directory', createdAt: 0, modifiedAt: 0 }, revision: '', system: true } satisfies LocalRecord);
      }
    };
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); database = undefined; };
      resolve(db);
    };
  });
  return database;
}

async function transaction<T>(
  mode: IDBTransactionMode,
  action: (meta: IDBObjectStore, content: IDBObjectStore, result: (value: T) => void) => void,
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['meta', 'content'], mode);
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(tx.error ?? new Error('文件操作已取消'));
    action(tx.objectStore('meta'), tx.objectStore('content'), next => { value = next; });
  });
}

function request<T>(operation: IDBRequest<T>, receive: (value: T) => void) {
  operation.onsuccess = () => receive(operation.result);
}

function pathOf(meta: FSMeta) {
  return `${meta.parent === '/' ? '' : meta.parent}/${meta.name}`;
}

function childrenOf(parent: string, child: string) {
  return child === parent || child.startsWith(`${parent}/`);
}

function validName(name: string) {
  return Boolean(name.trim()) && name !== '.' && name !== '..' && !/[\\/\u0000]/.test(name);
}

function uniqueName(records: LocalRecord[], parent: string, name: string, ignore?: string) {
  const names = new Set(records.filter(record => !record.deleted && record.meta.parent === parent && record.meta.uuid !== ignore)
    .map(record => record.meta.name.toLowerCase()));
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let index = 2; names.has(candidate.toLowerCase()); index++) candidate = `${stem} (${index})${ext}`;
  return candidate;
}

function exists(records: LocalRecord[], path: string) {
  return path === '/' || records.some(record => !record.deleted && record.meta.type === 'directory' && pathOf(record.meta) === path);
}

function sizeOf(value: string) {
  const comma = value.indexOf(',');
  return value.startsWith('data:') && value.slice(0, comma).endsWith(';base64')
    ? Math.floor((value.length - comma - 1) * 3 / 4) - (value.endsWith('==') ? 2 : Number(value.endsWith('=')))
    : ENCODER.encode(value).byteLength;
}

function changed(record: LocalRecord, patch: Partial<FSMeta> = {}): LocalRecord {
  return { ...record, revision: crypto.randomUUID(), meta: { ...record.meta, ...patch, modifiedAt: Date.now() } };
}

function edit<T>(action: (records: LocalRecord[], meta: IDBObjectStore, content: IDBObjectStore) => T): Promise<T> {
  return transaction('readwrite', (meta, content, result) => {
    request<LocalRecord[]>(meta.getAll(), records => result(action(records, meta, content)));
  });
}

type MoveOptions = { newName?: string; setOriginalParent?: boolean; clearOriginalParent?: boolean };

function relocate(uuid: string, newParent?: string, opts: MoveOptions = {}) {
  return edit<FSMeta | null>((records, store) => {
    const record = records.find(entry => entry.meta.uuid === uuid && !entry.deleted);
    if (!record || record.system) return null;
    const oldPath = pathOf(record.meta);
    const parent = newParent ?? record.meta.parent;
    const proposed = opts.newName ?? record.meta.name;
    if (!validName(proposed) || !exists(records, parent) || (record.meta.type === 'directory' && childrenOf(oldPath, parent))) return null;
    const name = uniqueName(records, parent, proposed, uuid);
    const updated = changed(record, { parent, name });
    if (opts.setOriginalParent) updated.meta.originalParent = record.meta.parent;
    if (opts.clearOriginalParent) delete updated.meta.originalParent;
    store.put(updated);
    const newPath = pathOf(updated.meta);
    if (record.meta.type === 'directory' && newPath !== oldPath) {
      for (const child of records) {
        if (!child.deleted && childrenOf(oldPath, child.meta.parent)) {
          store.put(changed(child, { parent: newPath + child.meta.parent.slice(oldPath.length) }));
        }
      }
    }
    return updated.meta;
  });
}

export const localFS = {
  list(parent: string): Promise<FSMeta[]> {
    return transaction('readonly', (meta, _content, result) => {
      request<LocalRecord[]>(meta.index('parent').getAll(parent), records => result(records.filter(entry => !entry.deleted).map(entry => entry.meta)));
    });
  },
  create(parent: string, desired: string, type: FSMeta['type'], mimeType: string, value = '') {
    return edit<FSMeta | null>((records, meta, content) => {
      if (!validName(desired) || !exists(records, parent)) return null;
      const name = uniqueName(records, parent, desired);
      const uuid = crypto.randomUUID();
      const now = Date.now();
      const item: FSMeta = { uuid, name, parent, type, mimeType, size: sizeOf(value), createdAt: now, modifiedAt: now };
      meta.put({ meta: item, revision: crypto.randomUUID() } satisfies LocalRecord);
      if (type === 'file') content.put(value, uuid);
      return item;
    });
  },
  read(uuid: string): Promise<string | null> {
    return transaction('readonly', (_meta, content, result) => {
      request<string | undefined>(content.get(uuid), value => result(value ?? null));
    });
  },
  write(uuid: string, value: string): Promise<boolean> {
    return transaction('readwrite', (meta, content, result) => {
      request<LocalRecord | undefined>(meta.get(uuid), record => {
        if (!record || record.deleted || record.meta.type !== 'file') { result(false); return; }
        meta.put(changed(record, { size: sizeOf(value) }));
        content.put(value, uuid);
        result(true);
      });
    });
  },
  delete(uuid: string) {
    return edit<boolean>((records, meta, content) => {
      const record = records.find(entry => entry.meta.uuid === uuid && !entry.deleted);
      if (!record || record.system) return false;
      const path = pathOf(record.meta);
      for (const entry of records) {
        if (!entry.deleted && (entry === record || (record.meta.type === 'directory' && childrenOf(path, entry.meta.parent)))) {
          meta.put({ ...changed(entry), deleted: true });
          content.delete(entry.meta.uuid);
        }
      }
      return true;
    });
  },
  move: relocate,
  copy(uuid: string, targetParent: string) {
    return edit<FSMeta | null>((records, meta, content) => {
      const source = records.find(record => record.meta.uuid === uuid && !record.deleted);
      if (!source || source.system || !exists(records, targetParent)) return null;
      const root = pathOf(source.meta);
      if (source.meta.type === 'directory' && childrenOf(root, targetParent)) return null;
      const dot = source.meta.name.lastIndexOf('.');
      const desired = source.meta.parent !== targetParent ? source.meta.name : dot > 0
        ? `${source.meta.name.slice(0, dot)} - 副本${source.meta.name.slice(dot)}` : `${source.meta.name} - 副本`;
      const name = uniqueName(records, targetParent, desired);
      const now = Date.now();
      const duplicate = (entry: LocalRecord, parent: string, childName: string) => {
        const item: FSMeta = { ...entry.meta, uuid: crypto.randomUUID(), name: childName, parent, createdAt: now, modifiedAt: now };
        delete item.originalParent;
        meta.put({ meta: item, revision: crypto.randomUUID() } satisfies LocalRecord);
        if (item.type === 'file') request<string>(content.get(entry.meta.uuid), value => content.put(value ?? '', item.uuid));
        return item;
      };
      const item = duplicate(source, targetParent, name);
      if (item.type === 'directory') {
        for (const entry of records) {
          if (!entry.deleted && childrenOf(root, entry.meta.parent)) {
            duplicate(entry, pathOf(item) + entry.meta.parent.slice(root.length), entry.meta.name);
          }
        }
      }
      return item;
    });
  },
  records(): Promise<LocalRecord[]> {
    return transaction('readonly', (meta, _content, result) => {
      request<LocalRecord[]>(meta.getAll(), records => result(records.filter(entry => !entry.system)));
    });
  },
  candidate(uuid: string, revision: string): Promise<(RemoteFile & { base?: string }) | null> {
    return transaction('readonly', (meta, content, result) => {
      request<LocalRecord | undefined>(meta.get(uuid), entry => {
        if (!entry || entry.revision !== revision) { result(null); return; }
        if (entry.deleted || entry.meta.type === 'directory') { result(entry); return; }
        request<string | undefined>(content.get(uuid), value => result({ ...entry, content: value ?? '' }));
      });
    });
  },
  acknowledge(uuid: string, revision: string) {
    return transaction<void>('readwrite', (meta, _content, result) => {
      request<LocalRecord | undefined>(meta.get(uuid), entry => {
        if (entry) meta.put({ ...entry, base: revision });
        result();
      });
    });
  },
  accept(remote: RemoteFile, expected?: string): Promise<boolean> {
    if (remote.meta.parent === '/' && ROOTS.includes(remote.meta.name) && remote.meta.type === 'directory') return Promise.resolve(true);
    return transaction('readwrite', (meta, content, result) => {
      const { uuid } = remote.meta;
      request<LocalRecord | undefined>(meta.get(uuid), entry => {
        if (entry?.revision !== expected) { result(false); return; }
        const { content: value, ...record } = remote;
        meta.put({ ...record, base: record.revision } satisfies LocalRecord);
        if (remote.deleted) content.delete(uuid);
        else if (remote.meta.type === 'file') content.put(value ?? '', uuid);
        result(true);
      });
    });
  },
};
