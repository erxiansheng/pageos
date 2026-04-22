import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

const MAX_UPLOAD_SIZE = 25 * 1024 * 1024; // 25 MB

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  let body: { parent?: string; name?: string; content?: string; mimeType?: string };
  try { body = await request.json(); } catch { return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.parent || !body.name || !body.content) {
    return Response.json({ ok: false, error: 'Missing fields' }, { status: 400 });
  }

  const safeName = body.name.replace(/[/\\]/g, '_');
  const contentBytes = new TextEncoder().encode(body.content).length;

  if (contentBytes > MAX_UPLOAD_SIZE) {
    return Response.json({ ok: false, error: 'File too large (max 25MB)' }, { status: 413 });
  }

  const uuid = crypto.randomUUID();
  const now = Date.now();
  const meta = {
    uuid,
    name: safeName,
    type: 'file',
    parent: body.parent,
    size: contentBytes,
    mimeType: body.mimeType || 'application/octet-stream',
    createdAt: now,
    modifiedAt: now,
  };

  await env.PAGE_OS_KV.put(`fs:meta:${uuid}`, JSON.stringify(meta));
  await env.PAGE_OS_KV.put(`fs:content:${uuid}`, body.content);

  // Update parent index
  const indexKey = `fs:index:${body.parent}`;
  const existing = await env.PAGE_OS_KV.get(indexKey);
  const uuids: string[] = existing ? JSON.parse(existing) : [];
  uuids.push(uuid);
  await env.PAGE_OS_KV.put(indexKey, JSON.stringify(uuids));

  return Response.json({ ok: true, item: meta });
};
