import React from 'react';
import { create } from 'zustand';
import type { WindowInstance, WindowRect, WindowState } from '@/types/window.types';

let zCounter = 100;
const minimizeTimers = new Map<string, ReturnType<typeof setTimeout>>();

function stopMinimizing(id: string) {
  clearTimeout(minimizeTimers.get(id));
  minimizeTimers.delete(id);
}

interface WindowStore {
  windows: WindowInstance[];
  activeWindowId: string | null;

  openWindow: (appId: string, title: string, icon: React.ReactNode, defaultRect: WindowRect, props?: Record<string, unknown>, singleton?: boolean) => string;
  resetSession: () => void;
  closeWindow: (id: string) => void;
  removeWindow: (id: string) => void;
  minimizeWindow: (id: string) => void;
  restoreWindow: (id: string) => void;
  maximizeWindow: (id: string) => void;
  snapWindow: (id: string, snap: WindowState) => void;
  setWindowRect: (id: string, rect: Partial<WindowRect>) => void;
  focusWindow: (id: string) => void;
  setWindowTitle: (id: string, title: string) => void;
}

export const useWindowStore = create<WindowStore>((set, get) => ({
  windows: [],
  activeWindowId: null,

  openWindow: (appId, title, icon, defaultRect, props, singleton) => {
    const { windows } = get();
    if (singleton) {
      const existing = windows.find((w) => w.appId === appId && !w.isClosing);
      if (existing) {
        if (props) set(state => ({ windows: state.windows.map(win => win.id === existing.id ? { ...win, props } : win) }));
        if (existing.state === 'minimized' || existing.isMinimizing) get().restoreWindow(existing.id);
        else get().focusWindow(existing.id);
        return existing.id;
      }
    }
    const id = crypto.randomUUID();
    const z = ++zCounter;
    set((s) => ({
      windows: [
        ...s.windows,
        {
          id,
          appId,
          title,
          icon,
          state: 'normal',
          rect: defaultRect,
          prevRect: defaultRect,
          zIndex: z,
          isClosing: false,
          isMinimizing: false,
          props,
        },
      ],
      activeWindowId: id,
    }));
    return id;
  },

  resetSession: () => {
    minimizeTimers.forEach(timer => clearTimeout(timer));
    minimizeTimers.clear();
    set({ windows: [], activeWindowId: null });
  },

  closeWindow: (id) => {
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, isClosing: true } : w
      ),
    }));
    setTimeout(() => get().removeWindow(id), 160);
  },

  removeWindow: (id) => {
    stopMinimizing(id);
    set((s) => {
      if (!s.windows.some(window => window.id === id)) return s;
      const remaining = s.windows.filter((w) => w.id !== id);
      const topmost = remaining
        .filter((w) => !w.isClosing && w.state !== 'minimized')
        .sort((a, b) => b.zIndex - a.zIndex)[0];
      return { windows: remaining, activeWindowId: topmost?.id ?? null };
    });
  },

  minimizeWindow: (id) => {
    const target = get().windows.find(win => win.id === id);
    if (!target || target.state === 'minimized' || target.isClosing || target.isMinimizing) return;
    const stateBeforeMinimize = target.state;
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, isMinimizing: true, isRestoring: false, stateBeforeMinimize } : w
      ),
    }));
    minimizeTimers.set(id, setTimeout(() => {
      minimizeTimers.delete(id);
      set((s) => {
        const remaining = s.windows.map((w) =>
          w.id === id ? { ...w, state: 'minimized' as WindowState, isMinimizing: false } : w
        );
        const topmost = remaining
          .filter((w) => !w.isClosing && w.state !== 'minimized')
          .sort((a, b) => b.zIndex - a.zIndex)[0];
        return { windows: remaining, activeWindowId: topmost?.id ?? null };
      });
    }, 200));
  },

  restoreWindow: (id) => {
    stopMinimizing(id);
    const z = ++zCounter;
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, state: w.stateBeforeMinimize ?? 'normal', zIndex: z, isMinimizing: false, isRestoring: true } : w
      ),
      activeWindowId: id,
    }));
  },

  maximizeWindow: (id) => {
    const z = ++zCounter;
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id
          ? {
              ...w,
              state: w.state === 'maximized' ? 'normal' : 'maximized',
              prevRect: w.state !== 'maximized' ? w.rect : w.prevRect,
              isRestoring: false,
              zIndex: z,
            }
          : w
      ),
      activeWindowId: id,
    }));
  },

  snapWindow: (id, snap) => {
    const z = ++zCounter;
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id
          ? { ...w, state: snap, prevRect: w.rect, zIndex: z, isRestoring: false }
          : w
      ),
      activeWindowId: id,
    }));
  },

  setWindowRect: (id, rectPatch) => {
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, rect: { ...w.rect, ...rectPatch } } : w
      ),
    }));
  },

  focusWindow: (id) => {
    if (get().activeWindowId === id) return;
    const z = ++zCounter;
    set((s) => ({
      windows: s.windows.map((w) =>
        w.id === id ? { ...w, zIndex: z } : w
      ),
      activeWindowId: id,
    }));
  },

  setWindowTitle: (id, title) => {
    set((s) => ({
      windows: s.windows.map((w) => (w.id === id ? { ...w, title } : w)),
    }));
  },
}));
