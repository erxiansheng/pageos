import type { EventContext } from '@cloudflare/workers-types';
import { getKV, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const kv = getKV(env);
  if (!kv) return jsonResponse({ ok: false, error: 'KV not bound' }, { status: 500 });

  let body: { password?: string };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.password) {
    return jsonResponse({ ok: false, error: 'Missing password' }, { status: 400 });
  }

  const storedHash = await kv.get('auth:password_hash');
  if (!storedHash) {
    return jsonResponse({ ok: false, error: 'No password set', isFirstRun: true }, { status: 401 });
  }

  const inputHash = await sha256Hex(body.password);
  if (inputHash !== storedHash) {
    return jsonResponse({ ok: false, error: 'Invalid password' }, { status: 401 });
  }

  const token = crypto.randomUUID();
  const expiry = Date.now() + 24 * 60 * 60 * 1000; // 24h
  await kv.put(`auth:session:${token}`, JSON.stringify({ expiry }), {
    expirationTtl: 86400,
  });

  // Initialize root directories on first successful login if not existing
  await ensureRootDirs(kv);

  return new Response(JSON.stringify({ ok: true, token }), {
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': `session=${token}; HttpOnly; SameSite=Strict; Max-Age=86400; Path=/`,
    },
  });
};

async function ensureRootDirs(kv: KVNamespace) {
  const rootIndex = await kv.get('fs:index:/');
  const existingUuids: string[] = rootIndex ? JSON.parse(rootIndex) : [];

  const expected = ['Desktop', 'Documents', 'Pictures', 'Music', 'Videos', 'Downloads', 'Recycle Bin'];

  // Find which expected dirs already exist (by name) so we don't duplicate.
  const existingNames = new Set<string>();
  for (const uuid of existingUuids) {
    const m = await kv.get(`fs:meta:${uuid}`);
    if (m) {
      try { existingNames.add(JSON.parse(m).name); } catch { /* skip */ }
    }
  }

  let changed = false;
  for (const name of expected) {
    if (existingNames.has(name)) continue;
    const uuid = crypto.randomUUID();
    const now = Date.now();
    const meta = { uuid, name, type: 'directory', parent: '/', size: 0, mimeType: 'inode/directory', createdAt: now, modifiedAt: now };
    await kv.put(`fs:meta:${uuid}`, JSON.stringify(meta));
    await kv.put(`fs:index:/${name}`, JSON.stringify([]));
    existingUuids.push(uuid);
    changed = true;
  }

  if (changed) {
    await kv.put('fs:index:/', JSON.stringify(existingUuids));
  }
}
