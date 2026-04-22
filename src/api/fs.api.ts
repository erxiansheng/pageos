import type { FSMeta } from '@/types/fs.types';

const BASE = '/api/fs';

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
    const res = await fetch(`${BASE}/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent, name, type, mimeType }),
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
    const res = await fetch(`${BASE}/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent, name, content, mimeType }),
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
};
