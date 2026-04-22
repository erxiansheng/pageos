import type { EventContext } from '@cloudflare/workers-types';
import { getKV } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const kv = getKV(env);
  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  if (kv && match?.[1]) {
    await kv.delete(`auth:session:${match[1]}`);
  }
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': 'session=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/',
    },
  });
};
