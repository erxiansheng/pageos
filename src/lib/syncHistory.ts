/**
 * Local-only sync history log. Keeps the most recent 10 sync attempts
 * (success or failure) in `localStorage`. Never sent to the cloud.
 */
const STORAGE_KEY = 'pageos:sync-history';
const MAX_ENTRIES = 10;

export interface SyncHistoryEntry {
  at: number;          // epoch ms
  ok: boolean;
  trigger: 'auto' | 'manual';
  detail?: string;     // optional human readable note (e.g. "3 路径失败")
}

type Listener = (entries: SyncHistoryEntry[]) => void;
const listeners = new Set<Listener>();

export function readSyncHistory(): SyncHistoryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr as SyncHistoryEntry[];
  } catch {
    return [];
  }
}

export function pushSyncHistory(entry: SyncHistoryEntry): void {
  const next = [entry, ...readSyncHistory()].slice(0, MAX_ENTRIES);
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore quota */ }
  listeners.forEach((fn) => { try { fn(next); } catch { /* ignore */ } });
}

export function clearSyncHistory(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  listeners.forEach((fn) => { try { fn([]); } catch { /* ignore */ } });
}

export function subscribeSyncHistory(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
