import type { EventContext } from '@cloudflare/workers-types';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

export const onRequestGet: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  // Defensive: if KV binding is missing the function would throw 500.
  // Surface a clear JSON error so the client can show a useful message.
  if (!env.PAGE_OS_KV) {
    return Response.json(
      { ok: false, isFirstRun: false, error: 'KV namespace PAGE_OS_KV is not bound on this deployment.' },
      { status: 500 },
    );
  }

  const hash = await env.PAGE_OS_KV.get('auth:password_hash');
  const isFirstRun = !hash;

  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  const token = match?.[1];

  if (!token) {
    return Response.json({ ok: false, isFirstRun });
  }

  const sessionData = await env.PAGE_OS_KV.get(`auth:session:${token}`);
  if (!sessionData) {
    // session cookie present but invalid – still report first-run status correctly
    return Response.json({ ok: false, isFirstRun });
  }

  const session = JSON.parse(sessionData);
  if (Date.now() > session.expiry) {
    await env.PAGE_OS_KV.delete(`auth:session:${token}`);
    return Response.json({ ok: false, isFirstRun });
  }

  return Response.json({ ok: true, token, isFirstRun: false });
};
