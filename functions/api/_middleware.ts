// Shared helpers for all Pages Functions.
// EdgeOne Pages exposes KV bindings as GLOBAL variables (e.g. `PAGE_OS_KV.get(...)`),
// while Cloudflare Pages exposes them on `env`. We support both so the same code
// works in either runtime.

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

/** Resolve the PAGE_OS_KV namespace from either env (Cloudflare style) or global (EdgeOne style). */
export function getKV(env: Env | undefined): KVNamespace | null {
  if (env && env.PAGE_OS_KV) return env.PAGE_OS_KV;
  if (typeof PAGE_OS_KV !== 'undefined' && PAGE_OS_KV) return PAGE_OS_KV;
  return null;
}

/**
 * Construct a JSON response. We avoid `Response.json()` because EdgeOne Pages'
 * V8 runtime does NOT implement that static method and throws (causing 545).
 */
export function jsonResponse(body: unknown, init?: { status?: number; headers?: Record<string, string> }): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=UTF-8',
    'Access-Control-Allow-Origin': '*',
    ...(init?.headers ?? {}),
  });
  return new Response(JSON.stringify(body), { status: init?.status ?? 200, headers });
}

// Use a permissive Request type so this works with both the DOM lib's Request
// and Cloudflare's augmented Request<unknown, IncomingRequestCfProperties>.
type AnyRequest = { headers: { get(name: string): string | null } };

export async function requireAuth(
  request: AnyRequest,
  env: Env | undefined,
): Promise<{ ok: true; kv: KVNamespace } | Response> {
  const kv = getKV(env);
  if (!kv) {
    return jsonResponse(
      { ok: false, error: 'KV binding PAGE_OS_KV is not configured on this deployment.' },
      { status: 500 },
    );
  }

  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  const token = match?.[1];
  if (!token) return jsonResponse({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const data = await kv.get(`auth:session:${token}`);
  if (!data) return jsonResponse({ ok: false, error: 'Session expired' }, { status: 401 });

  const session = JSON.parse(data);
  if (Date.now() > session.expiry) {
    await kv.delete(`auth:session:${token}`);
    return jsonResponse({ ok: false, error: 'Session expired' }, { status: 401 });
  }

  return { ok: true, kv };
}

export function cors(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(response.body, { status: response.status, headers });
}
