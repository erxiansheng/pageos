/**
 * Background filesystem sync manager.
 *
 *   - On boot, hydrates the in-memory FS cache from IndexedDB so the UI feels instant.
 *   - Periodically refreshes any directory the user has touched in this session.
 *   - Emits notifications on failure; success is silent ("无感同步").
 *   - Driven by `useSystemStore.settings.syncIntervalSec` (0 disables).
 */
import { fsApi } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import { useSystemStore } from '@/store/system.store';
import { idb } from './idb';
import { fsBus } from './fsBus';
import { pushSyncHistory } from './syncHistory';

const ROOT_PATHS = ['/', '/Desktop', '/Documents', '/Pictures', '/Music', '/Videos', '/Downloads', '/Recycle Bin'];

let timer: number | null = null;
let inFlight = false;
let consecutiveFailures = 0;
let lastFailureNotifiedAt = 0;

/** Hydrate in-memory cache from IndexedDB. Returns once done. */
export async function hydrateFromIDB(): Promise<void> {
  const cached = await idb.listDirs();
  if (cached.length === 0) return;
  const setDir = useFSStore.getState().setDir;
  for (const { path, items } of cached) setDir(path, items);
}

/** Pull every well-known root directory from the server and update both caches. */
export async function preloadAll(): Promise<{ ok: number; failed: number }> {
  const setDir = useFSStore.getState().setDir;
  let ok = 0;
  let failed = 0;
  await Promise.all(
    ROOT_PATHS.map(async (p) => {
      try {
        const items = await fsApi.list(p);
        setDir(p, items);
        await idb.setDir(p, items);
        ok++;
      } catch { failed++; }
    }),
  );
  return { ok, failed };
}

/** Refresh paths that already live in memory cache (i.e. user has visited them). */
async function syncOnce(): Promise<boolean> {
  const { cache, setDir } = useFSStore.getState();
  const paths = new Set<string>([...Object.keys(cache), ...ROOT_PATHS]);
  let allOk = true;
  await Promise.all(
    Array.from(paths).map(async (p) => {
      try {
        const items = await fsApi.list(p);
        setDir(p, items);
        await idb.setDir(p, items);
      } catch { allOk = false; }
    }),
  );
  await idb.setKV('lastSyncAt', Date.now());
  useSystemStore.setState({ lastSyncAt: Date.now() });
  return allOk;
}

function schedule(intervalSec: number): void {
  if (timer !== null) { window.clearInterval(timer); timer = null; }
  if (!intervalSec || intervalSec <= 0) return;
  timer = window.setInterval(async () => {
    if (inFlight) return;
    inFlight = true;
    try {
      const ok = await syncOnce();
      pushSyncHistory({ at: Date.now(), ok, trigger: 'auto' });
      if (ok) {
        consecutiveFailures = 0;
        // success is silent
      } else {
        consecutiveFailures++;
        // throttle failure notifications: at most one per minute
        const now = Date.now();
        if (now - lastFailureNotifiedAt > 60_000) {
          lastFailureNotifiedAt = now;
          useSystemStore.getState().addNotification({
            title: '同步失败',
            body: `已连续 ${consecutiveFailures} 次同步失败，请检查网络。`,
            type: 'warning',
          });
        }
      }
      // Tell subscribers (Desktop / open FileExplorers) to redraw.
      fsBus.emit('*');
    } finally {
      inFlight = false;
    }
  }, intervalSec * 1000);
}

/** Start the sync loop and react to setting changes. */
export function startSyncManager(): void {
  const initial = useSystemStore.getState().settings.syncIntervalSec ?? 30;
  schedule(initial);

  // Re-schedule whenever the interval setting changes
  let prev = initial;
  useSystemStore.subscribe((state) => {
    const next = state.settings.syncIntervalSec ?? 30;
    if (next !== prev) {
      prev = next;
      schedule(next);
    }
  });
}

/** Force an immediate sync (used by manual "立即同步" button). */
export async function syncNow(): Promise<boolean> {
  if (inFlight) return true;
  inFlight = true;
  try {
    const ok = await syncOnce();
    pushSyncHistory({ at: Date.now(), ok, trigger: 'manual' });
    fsBus.emit('*');
    if (ok) {
      useSystemStore.getState().addNotification({ title: '同步完成', body: '本地缓存已与服务器对齐。', type: 'success' });
    } else {
      useSystemStore.getState().addNotification({ title: '同步失败', body: '部分目录未能同步，请稍后重试。', type: 'warning' });
    }
    return ok;
  } finally {
    inFlight = false;
  }
}
