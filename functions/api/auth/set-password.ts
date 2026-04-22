import type { EventContext } from '@cloudflare/workers-types';
import { getKV, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function isAuthed(request: Request, kv: KVNamespace): Promise<boolean> {
  const cookie = request.headers.get('Cookie') ?? '';
  const match = cookie.match(/session=([^;]+)/);
  if (!match?.[1]) return false;
  const data = await kv.get(`auth:session:${match[1]}`);
  if (!data) return false;
  const session = JSON.parse(data);
  return Date.now() <= session.expiry;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const kv = getKV(env);
  if (!kv) return jsonResponse({ ok: false, error: 'KV not bound' }, { status: 500 });

  let body: { password?: string };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.password) {
    return jsonResponse({ ok: false, error: 'Missing password' }, { status: 400 });
  }

  // Allow first-run (no password set) OR authenticated session to change password
  const existingHash = await kv.get('auth:password_hash');
  const isFirstRun = !existingHash;
  const authed = await isAuthed(request, kv);

  if (!isFirstRun && !authed) {
    return jsonResponse({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const hash = await sha256Hex(body.password);
  await kv.put('auth:password_hash', hash);

  return jsonResponse({ ok: true });
};
