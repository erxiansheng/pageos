import type { EventContext, KVNamespace } from '@cloudflare/workers-types';
import { requireAuth, jsonResponse } from '../_middleware';

interface Env {
  PAGE_OS_KV?: KVNamespace;
}

interface FSMetaRecord {
  uuid: string;
  name: string;
  type: 'file' | 'directory';
  parent: string;
  size: number;
  mimeType: string;
  createdAt: number;
  modifiedAt: number;
  originalParent?: string;
}

function itemPath(meta: Pick<FSMetaRecord, 'parent' | 'name'>): string {
  return meta.parent === '/' ? `/${meta.name}` : `${meta.parent}/${meta.name}`;
}

function splitName(name: string): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return { stem: name, ext: '' };
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

async function existingNames(kv: KVNamespace, parent: string, excludeUuid: string): Promise<Set<string>> {
  const indexData = await kv.get(`fs:index:${parent}`);
  if (!indexData) return new Set();
  const uuids: string[] = JSON.parse(indexData);
  const names = await Promise.all(uuids.filter((uuid) => uuid !== excludeUuid).map(async (uuid) => {
    const data = await kv.get(`fs:meta:${uuid}`);
    return data ? (JSON.parse(data) as FSMetaRecord).name : null;
  }));
  return new Set(names.filter((name): name is string => Boolean(name)).map((name) => name.toLowerCase()));
}

async function uniqueName(kv: KVNamespace, parent: string, desired: string, excludeUuid: string): Promise<string> {
  const names = await existingNames(kv, parent, excludeUuid);
  if (!names.has(desired.toLowerCase())) return desired;
  const { stem, ext } = splitName(desired);
  for (let index = 2; index < 1000; index++) {
    const candidate = `${stem} (${index})${ext}`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `${stem} (${Date.now()})${ext}`;
}

async function removeFromIndex(kv: KVNamespace, parent: string, uuid: string): Promise<void> {
  const indexKey = `fs:index:${parent}`;
  const indexData = await kv.get(indexKey);
  if (!indexData) return;
  const uuids: string[] = JSON.parse(indexData);
  await kv.put(indexKey, JSON.stringify(uuids.filter((item) => item !== uuid)));
}

async function addToIndex(kv: KVNamespace, parent: string, uuid: string): Promise<void> {
  const indexKey = `fs:index:${parent}`;
  const indexData = await kv.get(indexKey);
  const uuids: string[] = indexData ? JSON.parse(indexData) : [];
  if (!uuids.includes(uuid)) uuids.push(uuid);
  await kv.put(indexKey, JSON.stringify(uuids));
}

async function rewriteDirectoryTree(kv: KVNamespace, oldPath: string, newPath: string): Promise<void> {
  const indexData = await kv.get(`fs:index:${oldPath}`);
  const childUuids: string[] = indexData ? JSON.parse(indexData) : [];
  await kv.put(`fs:index:${newPath}`, JSON.stringify(childUuids));
  if (oldPath !== newPath) await kv.delete(`fs:index:${oldPath}`);

  for (const childUuid of childUuids) {
    const metaData = await kv.get(`fs:meta:${childUuid}`);
    if (!metaData) continue;
    const child = JSON.parse(metaData) as FSMetaRecord;
    const childOldPath = itemPath(child);
    child.parent = newPath;
    child.modifiedAt = Date.now();
    await kv.put(`fs:meta:${childUuid}`, JSON.stringify(child));
    if (child.type === 'directory') await rewriteDirectoryTree(kv, childOldPath, itemPath(child));
  }
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  let body: { uuid?: string; newParent?: string; newName?: string; setOriginalParent?: boolean; clearOriginalParent?: boolean };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.uuid || !body.newParent) return jsonResponse({ ok: false, error: 'Missing fields' }, { status: 400 });

  const metaData = await kv.get(`fs:meta:${body.uuid}`);
  if (!metaData) return jsonResponse({ ok: false, error: 'Not found' }, { status: 404 });

  const meta = JSON.parse(metaData) as FSMetaRecord;
  const oldParent = meta.parent;
  const oldPath = itemPath(meta);
  const desiredName = body.newName || meta.name;

  if (meta.type === 'directory' && (body.newParent === oldPath || body.newParent.startsWith(`${oldPath}/`))) {
    return jsonResponse({ ok: false, error: 'Cannot move a directory into itself' }, { status: 400 });
  }

  if (oldParent === body.newParent && desiredName === meta.name && !body.setOriginalParent && !body.clearOriginalParent) {
    return jsonResponse({ ok: true, item: meta });
  }

  const finalName = await uniqueName(kv, body.newParent, desiredName, body.uuid);
  await removeFromIndex(kv, oldParent, body.uuid);
  await addToIndex(kv, body.newParent, body.uuid);

  if (body.setOriginalParent) meta.originalParent = oldParent;
  if (body.clearOriginalParent) delete meta.originalParent;
  meta.parent = body.newParent;
  meta.name = finalName;
  meta.modifiedAt = Date.now();
  await kv.put(`fs:meta:${body.uuid}`, JSON.stringify(meta));

  if (meta.type === 'directory') await rewriteDirectoryTree(kv, oldPath, itemPath(meta));

  return jsonResponse({ ok: true, item: meta });
};