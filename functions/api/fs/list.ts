import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const path = url.searchParams.get('path') || '/';

  const indexData = await env.PAGE_OS_KV.get(`fs:index:${path}`);
  if (!indexData) {
    return Response.json({ ok: true, items: [] });
  }

  const uuids: string[] = JSON.parse(indexData);
  const items = await Promise.all(
    uuids.map(async uuid => {
      const metaData = await env.PAGE_OS_KV.get(`fs:meta:${uuid}`);
      return metaData ? JSON.parse(metaData) : null;
    })
  );

  return Response.json({ ok: true, items: items.filter(Boolean) });
};
