import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequest: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  if (request.method === 'GET') {
    const data = await kv.get('settings:system');
    return jsonResponse({ ok: true, settings: data ? JSON.parse(data) : null });
  }

  if (request.method === 'PUT') {
    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

    const stored = await kv.get('settings:system');
    const previous = stored ? JSON.parse(stored) : {};
    await kv.put('settings:system', JSON.stringify({ ...previous, ...body }));
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ ok: false, error: 'Method not allowed' }, { status: 405 });
};
