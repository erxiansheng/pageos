import { localFS, type RemoteFile } from './localFS';
import { fsBus } from './fsBus';
import { pushSyncHistory } from './syncHistory';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { syncSettings } from '@/api/settings.api';

const FILES = '/api/sync/files';
let session: AbortController | undefined;
let pending: Promise<boolean> | undefined;

async function exchange(url: string, signal: AbortSignal, init?: RequestInit) {
  const response = await fetch(url, { ...init, signal, cache: 'no-store' });
  if (response.status === 401) useAuthStore.getState().logout();
  return response;
}

async function remoteRevisions(signal: AbortSignal) {
  const revisions = new Map<string, string>();
  for (const legacy of ['1', '0']) {
    let cursor: string | null = null;
    do {
      const params = new URLSearchParams({ legacy });
      if (cursor) params.set('cursor', cursor);
      const response = await exchange(`${FILES}?${params}`, signal);
      if (!response.ok) throw new Error('无法读取云端文件目录');
      const page: { items: { uuid: string; revision: string }[]; cursor: string | null } = await response.json();
      for (const { uuid, revision } of page.items) revisions.set(uuid, revision);
      cursor = page.cursor;
    } while (cursor);
  }
  return revisions;
}

async function synchronize(signal: AbortSignal) {
  const conflicts: string[] = [];
  const failed: string[] = [];
  const known = await remoteRevisions(signal);
  const local = new Map((await localFS.records()).map(entry => [entry.meta.uuid, entry]));
  for (const [uuid, revision] of known) {
    signal.throwIfAborted();
    const entry = local.get(uuid);
    if (entry?.revision === revision) {
      if (entry.base !== revision) await localFS.acknowledge(uuid, revision);
      continue;
    }
    if (entry && entry.revision !== entry.base) {
      if (entry.base !== revision) conflicts.push(entry.meta.name);
      continue;
    }
    const result = await exchange(`${FILES}?uuid=${encodeURIComponent(uuid)}`, signal);
    if (!result.ok) { failed.push(entry?.meta.name ?? uuid); continue; }
    const remote: RemoteFile = await result.json();
    signal.throwIfAborted();
    await localFS.accept(remote, entry?.revision);
  }

  for (const [uuid, entry] of local) {
    signal.throwIfAborted();
    if (entry.revision === entry.base || entry.revision === known.get(uuid)) continue;
    if (known.has(uuid) && entry.base !== known.get(uuid)) continue;
    if (entry.deleted && !entry.base) continue;
    const candidate = await localFS.candidate(uuid, entry.revision);
    if (!candidate) continue;
    const result = await exchange(FILES, signal, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(candidate),
    });
    if (result.status === 409) conflicts.push(entry.meta.name);
    else if (!result.ok) failed.push(entry.meta.name);
    else await localFS.acknowledge(uuid, entry.revision);
  }
  try { await syncSettings(signal); }
  catch { failed.push('系统设置'); }
  return { conflicts, failed };
}

function run(trigger: 'auto' | 'manual') {
  if (!session || !useAuthStore.getState().isAuthenticated || !navigator.onLine) return Promise.resolve(false);
  if (pending) return pending;
  const { signal } = session;
  pending = (async () => {
    let ok = false;
    let message = '';
    try {
      const { conflicts, failed } = await synchronize(signal);
      ok = conflicts.length === 0 && failed.length === 0;
      if (conflicts.length) message = `发现同一文件的不同版本，本机编辑已保留：${conflicts.slice(0, 3).join('、')}。`;
      if (failed.length) message += ` 暂未同步：${failed.slice(0, 3).join('、')}。`;
      fsBus.emit('*');
      if (ok) useSystemStore.setState({ lastSyncAt: Date.now() });
    } catch {
      message = '暂时无法连接同步服务，本机数据已保留。';
    } finally {
      pending = undefined;
    }
    if (signal.aborted) return false;
    pushSyncHistory({ at: Date.now(), ok, trigger });
    if (trigger === 'manual' || !ok && message !== lastError) {
      useSystemStore.getState().addNotification({
        title: ok ? '同步完成' : '同步未完成',
        body: message || '本机文件和设置已同步。',
        type: ok ? 'success' : 'warning',
      });
    }
    lastError = message;
    return ok;
  })();
  return pending;
}

let lastError = '';

export function startSyncManager() {
  const controller = new AbortController();
  session = controller;
  lastError = '';
  let timer = 0;
  const refresh = () => void run('auto');
  let interval = -1;
  const schedule = (next: number) => {
    if (interval === next) return;
    interval = next;
    window.clearInterval(timer);
    if (next > 0) timer = window.setInterval(refresh, next * 1000);
  };
  const unsubscribe = useSystemStore.subscribe(state => schedule(state.settings.syncIntervalSec));
  schedule(useSystemStore.getState().settings.syncIntervalSec);
  window.addEventListener('online', refresh);
  if (pending) void pending.then(() => { if (!controller.signal.aborted) refresh(); });
  else refresh();
  return () => {
    controller.abort();
    if (session === controller) session = undefined;
    unsubscribe();
    window.clearInterval(timer);
    window.removeEventListener('online', refresh);
  };
}

export function syncNow() { return run('manual'); }
