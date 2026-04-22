import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  let body: { uuid?: string; targetParent?: string };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.uuid || !body.targetParent) {
    return jsonResponse({ ok: false, error: 'Missing fields' }, { status: 400 });
  }

  const metaData = await kv.get(`fs:meta:${body.uuid}`);
  if (!metaData) return jsonResponse({ ok: false, error: 'Source not found' }, { status: 404 });

  const sourceMeta = JSON.parse(metaData);
  const newUuid = crypto.randomUUID();
  const now = Date.now();
  const newMeta = {
    ...sourceMeta,
    uuid: newUuid,
    parent: body.targetParent,
    createdAt: now,
    modifiedAt: now,
    name: `${sourceMeta.name} (鍓湰)`,
  };

  await kv.put(`fs:meta:${newUuid}`, JSON.stringify(newMeta));

  if (sourceMeta.type === 'file') {
    const content = await kv.get(`fs:content:${body.uuid}`);
    if (content !== null) {
      await kv.put(`fs:content:${newUuid}`, content);
    }
  }

  const indexKey = `fs:index:${body.targetParent}`;
  const existing = await kv.get(indexKey);
  const uuids: string[] = existing ? JSON.parse(existing) : [];
  uuids.push(newUuid);
  await kv.put(indexKey, JSON.stringify(uuids));

  return jsonResponse({ ok: true, item: newMeta });
};
