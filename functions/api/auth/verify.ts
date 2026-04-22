import type { EventContext } from '@cloudflare/workers-types';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  const token = match?.[1];

  if (!token) {
    // Check if first run (no password set)
    const hash = await env.PAGE_OS_KV.get('auth:password_hash');
    return Response.json({ ok: false, isFirstRun: !hash });
  }

  const sessionData = await env.PAGE_OS_KV.get(`auth:session:${token}`);
  if (!sessionData) {
    return Response.json({ ok: false, isFirstRun: false });
  }

  const session = JSON.parse(sessionData);
  if (Date.now() > session.expiry) {
    await env.PAGE_OS_KV.delete(`auth:session:${token}`);
    return Response.json({ ok: false, isFirstRun: false });
  }

  return Response.json({ ok: true, token });
};
