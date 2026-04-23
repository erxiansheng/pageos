/**
 * Module-level clipboard for the desktop / file-explorer right-click
 * "复制 / 剪切 / 粘贴" actions. Only references file uuids so we don't have to
 * duplicate large file payloads.
 */
import type { FSMeta } from '@/types/fs.types';

export type ClipboardMode = 'copy' | 'cut';

export interface ClipboardEntry {
  mode: ClipboardMode;
  item: FSMeta;
}

let entry: ClipboardEntry | null = null;
type Listener = (e: ClipboardEntry | null) => void;
const listeners = new Set<Listener>();

export const desktopClipboard = {
  get(): ClipboardEntry | null { return entry; },
  set(e: ClipboardEntry | null): void {
    entry = e;
    listeners.forEach((fn) => { try { fn(entry); } catch { /* ignore */ } });
  },
  clear(): void { this.set(null); },
  subscribe(fn: Listener): () => void {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  },
};
