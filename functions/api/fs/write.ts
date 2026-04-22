import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestPut: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  let body: { uuid?: string; content?: string };
  try { body = await request.json(); } catch { return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.uuid || body.content === undefined) {
    return Response.json({ ok: false, error: 'Missing fields' }, { status: 400 });
  }

  const metaData = await env.PAGE_OS_KV.get(`fs:meta:${body.uuid}`);
  if (!metaData) return Response.json({ ok: false, error: 'File not found' }, { status: 404 });

  const meta = JSON.parse(metaData);
  meta.modifiedAt = Date.now();
  meta.size = new TextEncoder().encode(body.content).length;

  await env.PAGE_OS_KV.put(`fs:content:${body.uuid}`, body.content);
  await env.PAGE_OS_KV.put(`fs:meta:${body.uuid}`, JSON.stringify(meta));

  return Response.json({ ok: true });
};
