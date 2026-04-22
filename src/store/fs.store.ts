import { create } from 'zustand';
import type { FSMeta } from '@/types/fs.types';

interface FSStore {
  cache: Record<string, FSMeta[]>; // path -> children metas
  setDir: (path: string, items: FSMeta[]) => void;
  invalidate: (path: string) => void;
  invalidateAll: () => void;
}

export const useFSStore = create<FSStore>((set) => ({
  cache: {},
  setDir: (path, items) =>
    set((s) => ({ cache: { ...s.cache, [path]: items } })),
  invalidate: (path) =>
    set((s) => {
      const next = { ...s.cache };
      delete next[path];
      return { cache: next };
    }),
  invalidateAll: () => set({ cache: {} }),
}));
