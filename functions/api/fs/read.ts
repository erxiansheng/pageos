import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  const url = new URL(request.url);
  const uuid = url.searchParams.get('uuid');
  if (!uuid) return jsonResponse({ ok: false, error: 'Missing uuid' }, { status: 400 });

  const content = await kv.get(`fs:content:${uuid}`);
  if (content === null) return jsonResponse({ ok: false, error: 'Not found' }, { status: 404 });

  return jsonResponse({ ok: true, content });
};
