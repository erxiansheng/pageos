import type { EventContext } from '@cloudflare/workers-types';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  if (match?.[1]) {
    await env.PAGE_OS_KV.delete(`auth:session:${match[1]}`);
  }
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': 'session=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/',
    },
  });
};
