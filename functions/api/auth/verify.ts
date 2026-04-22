import type { EventContext } from '@cloudflare/workers-types';
import { getKV, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const kv = getKV(env);
  if (!kv) {
    return jsonResponse(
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
    return jsonResponse({ ok: false, isFirstRun });
  }

  const sessionData = await kv.get(`auth:session:${token}`);
  if (!sessionData) {
    return jsonResponse({ ok: false, isFirstRun });
  }

  const session = JSON.parse(sessionData);
  if (Date.now() > session.expiry) {
    await kv.delete(`auth:session:${token}`);
    return jsonResponse({ ok: false, isFirstRun });
  }

  return jsonResponse({ ok: true, token, isFirstRun: false });
};
