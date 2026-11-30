import { localFS } from '@/lib/localFS';
import { useAuthStore } from '@/store/auth.store';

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

export const fsApi = {
  list: localFS.list,
  create(parent: string, name: string, type: 'file' | 'directory', mimeType = 'text/plain') {
    return localFS.create(parent, name, type, mimeType);
  },
  read: localFS.read,
  write: localFS.write,
  delete: localFS.delete,
  async rename(uuid: string, newName: string) {
    return Boolean(await localFS.move(uuid, undefined, { newName }));
  },
  copy: localFS.copy,
  upload(parent: string, name: string, content: string, mimeType: string) {
    return localFS.create(parent, name, 'file', mimeType, content);
  },
  move: localFS.move,

  async kvStats(prefix = ''): Promise<KVStats | null> {
    if (!useAuthStore.getState().isAuthenticated) return null;
    const res = await fetch(`${BASE}/kv?prefix=${encodeURIComponent(prefix)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.ok ? data : null;
  },

  async deleteKvKey(key: string): Promise<boolean> {
    if (!useAuthStore.getState().isAuthenticated) return false;
    const res = await fetch(`${BASE}/kv`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key }),
    });
    return res.ok;
  },
};
