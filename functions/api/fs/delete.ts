import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

async function deleteRecursive(uuid: string, kv: KVNamespace): Promise<void> {
  const metaData = await kv.get(`fs:meta:${uuid}`);
  if (!metaData) return;
  const meta = JSON.parse(metaData);

  if (meta.type === 'directory') {
    const dirPath = meta.parent === '/' ? `/${meta.name}` : `${meta.parent}/${meta.name}`;
    const indexData = await kv.get(`fs:index:${dirPath}`);
    if (indexData) {
      const children: string[] = JSON.parse(indexData);
      await Promise.all(children.map(c => deleteRecursive(c, kv)));
      await kv.delete(`fs:index:${dirPath}`);
    }
  }

  await kv.delete(`fs:meta:${uuid}`);
  await kv.delete(`fs:content:${uuid}`);
}

export const onRequestDelete: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  // Support uuid via query string OR JSON body
  const url = new URL(request.url);
  let uuid = url.searchParams.get('uuid');
  if (!uuid) {
    try {
      const body = await request.json() as { uuid?: string };
      uuid = body.uuid ?? null;
    } catch { /* ignore */ }
  }
  if (!uuid) return jsonResponse({ ok: false, error: 'Missing uuid' }, { status: 400 });

  const metaData = await kv.get(`fs:meta:${uuid}`);
  if (!metaData) return jsonResponse({ ok: false, error: 'Not found' }, { status: 404 });

  const meta = JSON.parse(metaData);

  // Remove from parent index
  const parentIndexKey = `fs:index:${meta.parent}`;
  const parentData = await kv.get(parentIndexKey);
  if (parentData) {
    const parentUuids: string[] = JSON.parse(parentData);
    await kv.put(parentIndexKey, JSON.stringify(parentUuids.filter(u => u !== uuid)));
  }

  await deleteRecursive(uuid, kv);

  return jsonResponse({ ok: true });
};
