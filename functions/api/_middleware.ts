interface Env {
  PAGE_OS_KV: KVNamespace;
}

export async function requireAuth(request: Request, env: Env): Promise<{ ok: true } | Response> {
  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  const token = match?.[1];
  if (!token) return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const data = await env.PAGE_OS_KV.get(`auth:session:${token}`);
  if (!data) return Response.json({ ok: false, error: 'Session expired' }, { status: 401 });

  const session = JSON.parse(data);
  if (Date.now() > session.expiry) {
    await env.PAGE_OS_KV.delete(`auth:session:${token}`);
    return Response.json({ ok: false, error: 'Session expired' }, { status: 401 });
  }

  return { ok: true };
}

export function cors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(response.body, { status: response.status, headers });
}
