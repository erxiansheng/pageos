import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

/**
 * Move a file or directory to a different parent path.
 * Optionally rename and remember the original parent (for Recycle Bin restore).
 *
 * Body: { uuid: string; newParent: string; newName?: string; setOriginalParent?: boolean; clearOriginalParent?: boolean }
 *
 * For directories, this also rewrites the `fs:index:{path}` key (top-level only).
 * Nested children retain their `parent` field referring to the OLD path; this is acceptable
 * for our simple flat usage but means deeply-nested directory moves are not fully supported.
 */
export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  let body: { uuid?: string; newParent?: string; newName?: string; setOriginalParent?: boolean; clearOriginalParent?: boolean };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.uuid || !body.newParent) {
    return jsonResponse({ ok: false, error: 'Missing fields' }, { status: 400 });
  }

  const metaData = await kv.get(`fs:meta:${body.uuid}`);
  if (!metaData) return jsonResponse({ ok: false, error: 'Not found' }, { status: 404 });

  const meta = JSON.parse(metaData) as Record<string, unknown> & { parent: string; name: string; type: string };
  const oldParent = meta.parent;
  const oldName = meta.name;

  if (oldParent === body.newParent && (!body.newName || body.newName === oldName)) {
    return jsonResponse({ ok: true, item: meta });
  }

  // Remove from old parent index
  const oldIndexKey = `fs:index:${oldParent}`;
  const oldIndex = await kv.get(oldIndexKey);
  if (oldIndex) {
    const arr: string[] = JSON.parse(oldIndex);
    await kv.put(oldIndexKey, JSON.stringify(arr.filter(u => u !== body.uuid)));
  }

  // Add to new parent index
  const newIndexKey = `fs:index:${body.newParent}`;
  const newIndex = await kv.get(newIndexKey);
  const newArr: string[] = newIndex ? JSON.parse(newIndex) : [];
  if (!newArr.includes(body.uuid)) newArr.push(body.uuid);
  await kv.put(newIndexKey, JSON.stringify(newArr));

  // Update meta
  if (body.setOriginalParent) {
    (meta as Record<string, unknown>).originalParent = oldParent;
  }
  if (body.clearOriginalParent) {
    delete (meta as Record<string, unknown>).originalParent;
  }
  meta.parent = body.newParent;
  if (body.newName) meta.name = body.newName;
  meta.modifiedAt = Date.now() as unknown as never;

  await kv.put(`fs:meta:${body.uuid}`, JSON.stringify(meta));

  // For directories, move the directory's own index key
  if (meta.type === 'directory') {
    const oldDirPath = oldParent === '/' ? `/${oldName}` : `${oldParent}/${oldName}`;
    const newDirPath = body.newParent === '/' ? `/${meta.name}` : `${body.newParent}/${meta.name}`;
    if (oldDirPath !== newDirPath) {
      const idxData = await kv.get(`fs:index:${oldDirPath}`);
      if (idxData) {
        await kv.put(`fs:index:${newDirPath}`, idxData);
        await kv.delete(`fs:index:${oldDirPath}`);
      }
    }
  }

  return jsonResponse({ ok: true, item: meta });
};
