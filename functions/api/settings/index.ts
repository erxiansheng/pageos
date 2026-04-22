import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequest: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  if (request.method === 'GET') {
    const data = await env.PAGE_OS_KV.get('settings:system');
    return Response.json({ ok: true, settings: data ? JSON.parse(data) : null });
  }

  if (request.method === 'PUT') {
    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return Response.json({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

    await env.PAGE_OS_KV.put('settings:system', JSON.stringify(body));
    return Response.json({ ok: true });
  }

  return Response.json({ ok: false, error: 'Method not allowed' }, { status: 405 });
};
