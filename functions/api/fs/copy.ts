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

function copyName(name: string): string {
  const { stem, ext } = splitName(name);
  return `${stem} - 副本${ext}`;
}

async function existingNames(kv: KVNamespace, parent: string): Promise<Set<string>> {
  const indexData = await kv.get(`fs:index:${parent}`);
  if (!indexData) return new Set();
  const uuids: string[] = JSON.parse(indexData);
  const names = await Promise.all(uuids.map(async (uuid) => {
    const data = await kv.get(`fs:meta:${uuid}`);
    return data ? (JSON.parse(data) as FSMetaRecord).name : null;
  }));
  return new Set(names.filter((name): name is string => Boolean(name)).map((name) => name.toLowerCase()));
}

async function uniqueName(kv: KVNamespace, parent: string, desired: string): Promise<string> {
  const names = await existingNames(kv, parent);
  if (!names.has(desired.toLowerCase())) return desired;
  const { stem, ext } = splitName(desired);
  for (let index = 2; index < 1000; index++) {
    const candidate = `${stem} (${index})${ext}`;
    if (!names.has(candidate.toLowerCase())) return candidate;
  }
  return `${stem} (${Date.now()})${ext}`;
}

async function addToIndex(kv: KVNamespace, parent: string, uuid: string): Promise<void> {
  const indexKey = `fs:index:${parent}`;
  const existing = await kv.get(indexKey);
  const uuids: string[] = existing ? JSON.parse(existing) : [];
  if (!uuids.includes(uuid)) uuids.push(uuid);
  await kv.put(indexKey, JSON.stringify(uuids));
}

async function cloneItem(kv: KVNamespace, sourceUuid: string, targetParent: string, nameOverride?: string): Promise<FSMetaRecord> {
  const metaData = await kv.get(`fs:meta:${sourceUuid}`);
  if (!metaData) throw new Error('Source not found');
  const sourceMeta = JSON.parse(metaData) as FSMetaRecord;
  const now = Date.now();
  const newMeta: FSMetaRecord = {
    ...sourceMeta,
    uuid: crypto.randomUUID(),
    name: nameOverride ?? sourceMeta.name,
    parent: targetParent,
    createdAt: now,
    modifiedAt: now,
  };
  delete newMeta.originalParent;

  await kv.put(`fs:meta:${newMeta.uuid}`, JSON.stringify(newMeta));
  await addToIndex(kv, targetParent, newMeta.uuid);

  if (sourceMeta.type === 'file') {
    const content = await kv.get(`fs:content:${sourceUuid}`);
    if (content !== null) await kv.put(`fs:content:${newMeta.uuid}`, content);
  } else {
    const sourcePath = itemPath(sourceMeta);
    const targetPath = itemPath(newMeta);
    const indexData = await kv.get(`fs:index:${sourcePath}`);
    const childUuids: string[] = indexData ? JSON.parse(indexData) : [];
    await kv.put(`fs:index:${targetPath}`, JSON.stringify([]));
    for (const childUuid of childUuids) await cloneItem(kv, childUuid, targetPath);
  }

  return newMeta;
}

export const onRequestPost: (ctx: EventContext<Env, string, unknown>) => Promise<Response> = async ({ request, env }) => {
  const auth = await requireAuth(request, env);
  if (auth instanceof Response) return auth;
  const kv = auth.kv;

  let body: { uuid?: string; targetParent?: string };
  try { body = await request.json(); } catch { return jsonResponse({ ok: false, error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.uuid || !body.targetParent) return jsonResponse({ ok: false, error: 'Missing fields' }, { status: 400 });

  const sourceData = await kv.get(`fs:meta:${body.uuid}`);
  if (!sourceData) return jsonResponse({ ok: false, error: 'Source not found' }, { status: 404 });
  const sourceMeta = JSON.parse(sourceData) as FSMetaRecord;
  const sourcePath = itemPath(sourceMeta);
  if (sourceMeta.type === 'directory' && (body.targetParent === sourcePath || body.targetParent.startsWith(`${sourcePath}/`))) {
    return jsonResponse({ ok: false, error: 'Cannot copy a directory into itself' }, { status: 400 });
  }

  const desiredName = body.targetParent === sourceMeta.parent ? copyName(sourceMeta.name) : sourceMeta.name;
  const name = await uniqueName(kv, body.targetParent, desiredName);
  const item = await cloneItem(kv, body.uuid, body.targetParent, name);

  return jsonResponse({ ok: true, item });
};