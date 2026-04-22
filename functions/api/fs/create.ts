import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  let body: { parent?: string; name?: string; type?: string };
  try { body = await request.json(); } catch { return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.parent || !body.name || !body.type) {
    return Response.json({ ok: false, error: 'Missing fields' }, { status: 400 });
  }

  // Sanitize name to prevent path traversal
  const safeName = body.name.replace(/[/\\]/g, '_');

  const uuid = crypto.randomUUID();
  const now = Date.now();
  const meta = {
    uuid,
    name: safeName,
    type: body.type,
    parent: body.parent,
    size: 0,
    mimeType: body.type === 'directory' ? 'inode/directory' : 'text/plain',
    createdAt: now,
    modifiedAt: now,
  };

  await env.PAGE_OS_KV.put(`fs:meta:${uuid}`, JSON.stringify(meta));

  // Update parent index
  const indexKey = `fs:index:${body.parent}`;
  const existing = await env.PAGE_OS_KV.get(indexKey);
  const uuids: string[] = existing ? JSON.parse(existing) : [];
  uuids.push(uuid);
  await env.PAGE_OS_KV.put(indexKey, JSON.stringify(uuids));

  // If directory, create empty index for it
  if (body.type === 'directory') {
    const dirPath = body.parent === '/' ? `/${safeName}` : `${body.parent}/${safeName}`;
    await env.PAGE_OS_KV.put(`fs:index:${dirPath}`, JSON.stringify([]));
  }

  return Response.json({ ok: true, item: meta });
};
