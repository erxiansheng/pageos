import type { EventContext } from '@cloudflare/workers-types';
import type { FSMeta } from '../../../src/types/fs.types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env { PAGE_OS_KV?: KVNamespace }
interface Revision { revision: string; previous?: string }
interface FileRecord { meta: FSMeta; revision: string; deleted?: true; content?: string }

// Preserve the keys used by already-deployed sync databases.
const PREFIX = 'pageos_sync_head_';
const LEGACY = 'fs:meta:';
const idPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const compact = (uuid: string) => uuid.replaceAll('-', '');
const expand = (uuid: string) => uuid.replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
const headKey = (uuid: string) => PREFIX + compact(uuid);
const valueKey = (uuid: string, revision: string) => `pageos_sync_file_${compact(uuid)}_${compact(revision)}`;
const response = (value: unknown, status = 200) => jsonResponse(value, {
  status, headers: { 'Cache-Control': 'no-store' },
});

async function readLegacy(kv: KVNamespace, uuid: string): Promise<FileRecord | null> {
  const meta = await kv.get<FSMeta>(LEGACY + uuid, 'json');
  return meta && { meta, revision: `legacy:${meta.modifiedAt}` };
}

export async function onRequestGet({ request, env }: EventContext<Env, string, unknown>) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const { kv } = auth;
  const params = new URL(request.url).searchParams;
  const uuid = params.get('uuid');
  if (uuid) {
    if (!idPattern.test(uuid)) return response({ error: 'Invalid file ID' }, 400);
    const head = await kv.get<Revision>(headKey(uuid), 'json');
    if (head) {
      const record = await kv.get<FileRecord>(valueKey(uuid, head.revision), 'json');
      return record ? response(record) : response({ error: 'Try again while the file propagates' }, 503);
    }
    const record = await readLegacy(kv, uuid);
    if (!record) return response({ error: 'File not found' }, 404);
    if (record.meta.type === 'file') record.content = await kv.get('fs:content:' + uuid) ?? '';
    return response(record);
  }

  const legacy = params.get('legacy') === '1';
  const prefix = legacy ? LEGACY : PREFIX;
  const cursor = params.get('cursor') || undefined;
  const list = await kv.list({ prefix, cursor, limit: 80 });
  // Cloudflare returns name/list_complete; EdgeOne returns key/complete.
  const edge = list as unknown as { complete?: boolean; cursor?: string; keys: { name?: string; key?: string }[] };
  const items = await Promise.all(edge.keys.map(async entry => {
    const key = entry.name ?? entry.key;
    if (!key?.startsWith(prefix)) return null;
    const suffix = key.slice(prefix.length);
    const uuid = legacy ? suffix : expand(suffix);
    const head = legacy ? await readLegacy(kv, uuid) : await kv.get<Revision>(key, 'json');
    return head ? { uuid, revision: head.revision } : null;
  }));
  const done = edge.complete ?? list.list_complete;
  return response({ items: items.filter(Boolean), cursor: done ? null : edge.cursor ?? null });
}

export async function onRequestPut({ request, env }: EventContext<Env, string, unknown>) {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const { kv } = auth;
  const limit = 24 * 1024 * 1024;
  if (Number(request.headers.get('Content-Length')) > limit) return response({ error: 'File exceeds cloud storage limit' }, 413);
  let body: FileRecord & { base?: string };
  try { body = await request.json(); } catch { return response({ error: 'Invalid JSON' }, 400); }
  const { meta, revision, deleted, content, base } = body ?? {};
  if (!meta || typeof meta.uuid !== 'string' || !idPattern.test(meta.uuid) || typeof revision !== 'string' || !idPattern.test(revision) ||
    !['directory', 'file'].includes(meta.type) || typeof meta.name !== 'string' || !meta.name.trim() ||
    /[\\/\u0000]/.test(meta.name) || typeof meta.parent !== 'string' || !meta.parent.startsWith('/') ||
    (meta.type === 'file' && !deleted && typeof content !== 'string') || (deleted !== undefined && deleted !== true)) {
    return response({ error: 'Invalid file data' }, 400);
  }

  const uuid = meta.uuid;
  const head = await kv.get<Revision>(headKey(uuid), 'json');
  const current = head?.revision ?? (await readLegacy(kv, uuid))?.revision;
  if (current === revision) return response({ ok: true });
  if (current !== base) return response({ error: 'File changed on another device' }, 409);
  const value = JSON.stringify({ meta, revision, deleted, content: deleted ? undefined : content });
  if (new TextEncoder().encode(value).byteLength > limit) {
    return response({ error: 'File exceeds cloud storage limit' }, 413);
  }

  // Publish the pointer only after the complete revision is durable. Keep the
  // previous version for readers whose edge still has the previous pointer.
  await kv.put(valueKey(uuid, revision), value);
  await kv.put(headKey(uuid), JSON.stringify({ revision, previous: head?.revision }));
  if (head?.previous) await kv.delete(valueKey(uuid, head.previous)).catch(() => {});
  return response({ ok: true });
}
