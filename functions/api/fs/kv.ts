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

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  const url = new URL(request.url);
  const prefix = url.searchParams.get('prefix') ?? '';
  const keys: KVKeyUsage[] = [];
  let cursor: string | undefined;

  do {
    const page = await kv.list({ prefix, limit: 1000, cursor });
    const usage = await Promise.all(page.keys.map(async (key) => ({
      name: key.name,
      size: await sizeOfValue(kv, key.name),
      category: categoryForKey(key.name),
      expiration: key.expiration,
    })));
    keys.push(...usage);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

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