import type { EventContext } from '@cloudflare/workers-types';
import { requireAuth } from '../_middleware';

interface Env {
  PAGE_OS_KV: KVNamespace;
}

async function deleteRecursive(uuid: string, env: Env): Promise<void> {
  const metaData = await env.PAGE_OS_KV.get(`fs:meta:${uuid}`);
  if (!metaData) return;
  const meta = JSON.parse(metaData);

  if (meta.type === 'directory') {
    // Build the path for this directory
    const dirPath = await buildPath(uuid, env);
    const indexData = await env.PAGE_OS_KV.get(`fs:index:${dirPath}`);
    if (indexData) {
      const children: string[] = JSON.parse(indexData);
      await Promise.all(children.map(c => deleteRecursive(c, env)));
      await env.PAGE_OS_KV.delete(`fs:index:${dirPath}`);
    }
  }

  await env.PAGE_OS_KV.delete(`fs:meta:${uuid}`);
  await env.PAGE_OS_KV.delete(`fs:content:${uuid}`);
}

async function buildPath(uuid: string, env: Env): Promise<string> {
  const parts: string[] = [];
  let current = uuid;
  // Safety limit against infinite loops
  for (let i = 0; i < 20; i++) {
    const metaData = await env.PAGE_OS_KV.get(`fs:meta:${current}`);
    if (!metaData) break;
    const meta = JSON.parse(metaData);
    parts.unshift(meta.name);
    if (meta.parent === '/') break;
    // Find parent uuid from parent's parent index is complex; use parent path directly
    // The parent field stores the parent path, not uuid
    return meta.parent === '/' ? `/${meta.name}` : `${meta.parent}/${meta.name}`;
  }
  return '/' + parts.join('/');
}

export const onRequestDelete: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;

  const url = new URL(request.url);
  const uuid = url.searchParams.get('uuid');
  if (!uuid) return Response.json({ ok: false, error: 'Missing uuid' }, { status: 400 });

  const metaData = await env.PAGE_OS_KV.get(`fs:meta:${uuid}`);
  if (!metaData) return Response.json({ ok: false, error: 'Not found' }, { status: 404 });

  const meta = JSON.parse(metaData);

  // Remove from parent index
  const parentIndexKey = `fs:index:${meta.parent}`;
  const parentData = await env.PAGE_OS_KV.get(parentIndexKey);
  if (parentData) {
    const parentUuids: string[] = JSON.parse(parentData);
    await env.PAGE_OS_KV.put(parentIndexKey, JSON.stringify(parentUuids.filter(u => u !== uuid)));
  }

  await deleteRecursive(uuid, env);

  return Response.json({ ok: true });
};
