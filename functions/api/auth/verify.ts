import type { EventContext } from '@cloudflare/workers-types';
import { getKV } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const kv = getKV(env);
  if (!kv) {
    return Response.json(
      { ok: false, isFirstRun: false, error: 'KV namespace PAGE_OS_KV is not bound on this deployment.' },
      { status: 500 },
    );
  }

  const hash = await kv.get('auth:password_hash');
  const isFirstRun = !hash;

  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  const token = match?.[1];

  if (!token) {
    return Response.json({ ok: false, isFirstRun });
  }

  const sessionData = await kv.get(`auth:session:${token}`);
  if (!sessionData) {
    return Response.json({ ok: false, isFirstRun });
  }

  const session = JSON.parse(sessionData);
  if (Date.now() > session.expiry) {
    await kv.delete(`auth:session:${token}`);
    return Response.json({ ok: false, isFirstRun });
  }

  return Response.json({ ok: true, token, isFirstRun: false });
};
