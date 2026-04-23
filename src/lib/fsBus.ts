/**
 * Lightweight global event bus for filesystem changes.
 * Emit `fsBus.emit(path)` after any mutation so subscribers (Desktop, FileExplorer, …)
 * can refresh affected directories.
 */
type Listener = (path: string) => void;

const listeners = new Set<Listener>();

export const fsBus = {
  on(fn: Listener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  emit(path: string): void {
    listeners.forEach((l) => {
      try { l(path); } catch { /* ignore subscriber errors */ }
    });
  },
};
