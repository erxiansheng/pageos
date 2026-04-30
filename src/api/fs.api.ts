import type { FSMeta } from '@/types/fs.types';

const BASE = '/api/fs';

export interface KVKeyUsage {
  name: string;
  size: number;
  category: string;
  expiration?: number;
}

export interface KVStats {
  limitBytes: number;
  usedBytes: number;
  freeBytes: number;
  keyCount: number;
  groups: Record<string, { count: number; size: number }>;
  keys: KVKeyUsage[];
}

/** Build a non-conflicting filename in `parent`, e.g. "file.txt" -> "file (2).txt" */
async function uniqueName(parent: string, desired: string): Promise<string> {
  const items = await fsApi.list(parent);
  if (!items.some((i) => i.name === desired)) return desired;
  const dot = desired.lastIndexOf('.');
  const stem = dot > 0 ? desired.slice(0, dot) : desired;
  const ext = dot > 0 ? desired.slice(dot) : '';
  for (let n = 2; n < 1000; n++) {
    const cand = `${stem} (${n})${ext}`;
    if (!items.some((i) => i.name === cand)) return cand;
  }
  return `${stem} (${Date.now()})${ext}`;
}

export const fsApi = {
  async list(path: string): Promise<FSMeta[]> {
    const res = await fetch(`${BASE}/list?path=${encodeURIComponent(path)}`, {
      credentials: 'include',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.items ?? [];
  },

  async create(parent: string, name: string, type: 'file' | 'directory', mimeType = 'text/plain'): Promise<FSMeta | null> {
    const finalName = await uniqueName(parent, name);
    const res = await fetch(`${BASE}/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent, name: finalName, type, mimeType }),
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.item ?? data.meta ?? null;
  },

  async read(uuid: string): Promise<string | null> {
    const res = await fetch(`${BASE}/read?uuid=${encodeURIComponent(uuid)}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.content ?? null;
  },

  async write(uuid: string, content: string): Promise<boolean> {
    const res = await fetch(`${BASE}/write`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, content }),
      credentials: 'include',
    });
    return res.ok;
  },

  async delete(uuid: string): Promise<boolean> {
    const res = await fetch(`${BASE}/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid }),
      credentials: 'include',
    });
    return res.ok;
  },

  async rename(uuid: string, newName: string): Promise<boolean> {
    const res = await fetch(`${BASE}/rename`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, newName }),
      credentials: 'include',
    });
    return res.ok;
  },

  async copy(uuid: string, targetParent: string): Promise<FSMeta | null> {
    const res = await fetch(`${BASE}/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, targetParent }),
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.item ?? data.meta ?? null;
  },

  async upload(parent: string, name: string, content: string, mimeType: string): Promise<FSMeta | null> {
    const finalName = await uniqueName(parent, name);
    const res = await fetch(`${BASE}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent, name: finalName, content, mimeType }),
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.item ?? data.meta ?? null;
  },

  async move(uuid: string, newParent: string, opts: { newName?: string; setOriginalParent?: boolean; clearOriginalParent?: boolean } = {}): Promise<FSMeta | null> {
    const res = await fetch(`${BASE}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uuid, newParent, ...opts }),
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.item ?? null;
  },

  async kvStats(prefix = ''): Promise<KVStats | null> {
    const res = await fetch(`${BASE}/kv?prefix=${encodeURIComponent(prefix)}`, {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data.ok) return null;
    return {
      limitBytes: data.limitBytes,
      usedBytes: data.usedBytes,
      freeBytes: data.freeBytes,
      keyCount: data.keyCount,
      groups: data.groups ?? {},
      keys: data.keys ?? [],
    };
  },

  async deleteKvKey(key: string): Promise<boolean> {
    const res = await fetch(`${BASE}/kv`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
      credentials: 'include',
    });
    return res.ok;
  },
};
