import type { EventContext, KVNamespace } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  let body: { parent?: string; name?: string; type?: string; mimeType?: string };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.parent || !body.name || !body.type) {
    return jsonResponse({ ok: false, error: 'Missing fields' }, { status: 400 });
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
    mimeType: body.type === 'directory' ? 'inode/directory' : (body.mimeType || 'text/plain'),
    createdAt: now,
    modifiedAt: now,
  };

  await kv.put(`fs:meta:${uuid}`, JSON.stringify(meta));

  // Update parent index
  const indexKey = `fs:index:${body.parent}`;
  const existing = await kv.get(indexKey);
  const uuids: string[] = existing ? JSON.parse(existing) : [];
  uuids.push(uuid);
  await kv.put(indexKey, JSON.stringify(uuids));

  // If directory, create empty index for it
  if (body.type === 'directory') {
    const dirPath = body.parent === '/' ? `/${safeName}` : `${body.parent}/${safeName}`;
    await kv.put(`fs:index:${dirPath}`, JSON.stringify([]));
  }

  return jsonResponse({ ok: true, item: meta });
};
