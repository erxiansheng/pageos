import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  let body: { uuid?: string; targetParent?: string };
  try { body = await request.json(); } catch { return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.uuid || !body.targetParent) {
    return Response.json({ ok: false, error: 'Missing fields' }, { status: 400 });
  }

  const metaData = await env.PAGE_OS_KV.get(`fs:meta:${body.uuid}`);
  if (!metaData) return Response.json({ ok: false, error: 'Source not found' }, { status: 404 });

  const sourceMeta = JSON.parse(metaData);
  const newUuid = crypto.randomUUID();
  const now = Date.now();
  const newMeta = {
    ...sourceMeta,
    uuid: newUuid,
    parent: body.targetParent,
    createdAt: now,
    modifiedAt: now,
    name: `${sourceMeta.name} (副本)`,
  };

  await env.PAGE_OS_KV.put(`fs:meta:${newUuid}`, JSON.stringify(newMeta));

  // Copy content if file
  if (sourceMeta.type === 'file') {
    const content = await env.PAGE_OS_KV.get(`fs:content:${body.uuid}`);
    if (content !== null) {
      await env.PAGE_OS_KV.put(`fs:content:${newUuid}`, content);
    }
  }

  // Update target parent index
  const indexKey = `fs:index:${body.targetParent}`;
  const existing = await env.PAGE_OS_KV.get(indexKey);
  const uuids: string[] = existing ? JSON.parse(existing) : [];
  uuids.push(newUuid);
  await env.PAGE_OS_KV.put(indexKey, JSON.stringify(uuids));

  return Response.json({ ok: true, item: newMeta });
};
