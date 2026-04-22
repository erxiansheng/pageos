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
  const path = url.searchParams.get('path') || '/';

  const indexData = await kv.get(`fs:index:${path}`);
  if (!indexData) {
    return jsonResponse({ ok: true, items: [] });
  }

  const uuids: string[] = JSON.parse(indexData);
  const items = await Promise.all(
    uuids.map(async uuid => {
      const metaData = await kv.get(`fs:meta:${uuid}`);
      return metaData ? JSON.parse(metaData) : null;
    })
  );

  return jsonResponse({ ok: true, items: items.filter(Boolean) });
};
