import type { EventContext, KVNamespace } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

interface KVKeyUsage {
  name: string;
  size: number;
  category: string;
  expiration?: number;
}

interface FSMetaRecord {
  uuid: string;
  name: string;
  type: 'file' | 'directory';
  parent: string;
  size: number;
}

interface ListedKey {
  name: string;
  expiration?: number;
}

const KV_LIMIT_BYTES = 1024 * 1024 * 1024;

function categoryForKey(name: string): string {
  if (name.startsWith('fs:content:')) return '文件内容';
  if (name.startsWith('fs:meta:')) return '文件元数据';
  if (name.startsWith('fs:index:')) return '目录索引';
  if (name.startsWith('auth:')) return '登录会话';
  if (name.startsWith('settings:')) return '系统设置';
  return '其他';
}

async function sizeOfValue(kv: KVNamespace, key: string): Promise<number> {
  const value = await kv.get(key);
  if (value === null) return 0;
  return new TextEncoder().encode(value).length;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function extractListedKeys(page: unknown): ListedKey[] {
  const record = asRecord(page);
  const rawKeys = Array.isArray(record?.keys) ? record.keys : [];
  return rawKeys.map((raw) => {
    if (typeof raw === 'string') return { name: raw };
    const key = asRecord(raw);
    const name = typeof key?.name === 'string' ? key.name : typeof key?.key === 'string' ? key.key : '';
    const expiration = typeof key?.expiration === 'number' ? key.expiration : undefined;
    return { name, expiration };
  }).filter((key) => key.name.length > 0);
}

function nextCursor(page: unknown): string | undefined {
  const record = asRecord(page);
  const cursor = typeof record?.cursor === 'string' && record.cursor ? record.cursor : undefined;
  const complete = record?.list_complete === true || record?.listComplete === true || record?.complete === true;
  return complete ? undefined : cursor;
}

async function addUsage(kv: KVNamespace, usage: Map<string, KVKeyUsage>, key: string, prefix: string, expiration?: number): Promise<void> {
  if (prefix && !key.startsWith(prefix)) return;
  if (usage.has(key)) return;
  usage.set(key, {
    name: key,
    size: await sizeOfValue(kv, key),
    category: categoryForKey(key),
    expiration,
  });
}

async function addKnownFilesystemKeys(kv: KVNamespace, usage: Map<string, KVKeyUsage>, prefix: string): Promise<void> {
  const visitedPaths = new Set<string>();
  const roots = ['/', '/Desktop', '/Documents', '/Pictures', '/Music', '/Videos', '/Downloads', '/Recycle Bin'];

  const scanDir = async (path: string): Promise<void> => {
    if (visitedPaths.has(path)) return;
    visitedPaths.add(path);

    const indexKey = `fs:index:${path}`;
    const indexData = await kv.get(indexKey);
    if (indexData === null) return;
    await addUsage(kv, usage, indexKey, prefix);

    let uuids: string[] = [];
    try {
      const parsed = JSON.parse(indexData) as unknown;
      if (Array.isArray(parsed)) uuids = parsed.filter((item): item is string => typeof item === 'string');
    } catch { return; }

    await Promise.all(uuids.map(async (uuid) => {
      const metaKey = `fs:meta:${uuid}`;
      const metaData = await kv.get(metaKey);
      if (!metaData) return;
      await addUsage(kv, usage, metaKey, prefix);

      let meta: FSMetaRecord;
      try { meta = JSON.parse(metaData) as FSMetaRecord; } catch { return; }
      if (meta.type === 'file') {
        const contentKey = `fs:content:${uuid}`;
        if (meta.size > 0 || await kv.get(contentKey) !== null) await addUsage(kv, usage, contentKey, prefix);
        return;
      }

      const childPath = meta.parent === '/' ? `/${meta.name}` : `${meta.parent}/${meta.name}`;
      await scanDir(childPath);
    }));
  };

  for (const root of roots) await scanDir(root);
}

async function listKvUsage(kv: KVNamespace, prefix: string): Promise<Map<string, KVKeyUsage>> {
  const usage = new Map<string, KVKeyUsage>();
  let cursor: string | undefined;
  let pages = 0;

  try {
    do {
      const page = await kv.list({ prefix, limit: 1000, cursor });
      const listed = extractListedKeys(page);
      await Promise.all(listed.map((key) => addUsage(kv, usage, key.name, prefix, key.expiration)));
      cursor = nextCursor(page);
      pages += 1;
    } while (cursor && pages < 100);
  } catch {
    cursor = undefined;
  }

  await addKnownFilesystemKeys(kv, usage, prefix);
  return usage;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  const url = new URL(request.url);
  const prefix = url.searchParams.get('prefix') ?? '';
  const usage = await listKvUsage(kv, prefix);
  const keys = Array.from(usage.values());

  keys.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
  const usedBytes = keys.reduce((total, key) => total + key.size, 0);
  const groups = keys.reduce<Record<string, { count: number; size: number }>>((acc, key) => {
    acc[key.category] = acc[key.category] ?? { count: 0, size: 0 };
    acc[key.category].count += 1;
    acc[key.category].size += key.size;
    return acc;
  }, {});

  return jsonResponse({
    ok: true,
    limitBytes: KV_LIMIT_BYTES,
    usedBytes,
    freeBytes: Math.max(0, KV_LIMIT_BYTES - usedBytes),
    keyCount: keys.length,
    groups,
    keys,
  });
};

export const onRequestDelete: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  const url = new URL(request.url);
  let key = url.searchParams.get('key');
  if (!key) {
    try {
      const body = await request.json() as { key?: string };
      key = body.key ?? null;
    } catch { /* ignore */ }
  }
  if (!key) return jsonResponse({ ok: false, error: 'Missing key' }, { status: 400 });

  await kv.delete(key);
  return jsonResponse({ ok: true });
};