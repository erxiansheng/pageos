import '@/lib/legacyStorage';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SystemSettings {
  theme: 'light' | 'dark';
  desktopStyle: 'mac' | 'windows';
  wallpaper: string;
  windowTransparency: number;
  accentColor: string;
  username: string;
  aiMode?: 'local' | 'api';
  aiProvider: 'openai' | 'cloudflare' | 'gemini' | 'custom';
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl: string;
  aiAccountId: string; // for Cloudflare AI
  volume: number;
  /** Background sync interval in seconds. 0 disables auto-sync. Default 30. */
  syncIntervalSec: number;
}

export const MAX_WINDOW_TRANSPARENCY = 55;

export function windowTransparency(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(MAX_WINDOW_TRANSPARENCY, value)) : defaultSettings.windowTransparency;
}

const defaultSettings: SystemSettings = {
  theme: 'light',
  desktopStyle: 'mac',
  wallpaper: 'default',
  windowTransparency: 12,
  accentColor: '#0078d4',
  username: 'User',
  aiProvider: 'openai',
  aiApiKey: '',
  aiModel: 'gpt-4o-mini',
  aiBaseUrl: '',
  aiAccountId: '',
  volume: 80,
  syncIntervalSec: 30,
};

interface SystemStore {
  settings: SystemSettings;
  settingsDirty: boolean;
  isLoaded: boolean;
  notifications: Notification[];
  /** Timestamp (ms) of the last successful background sync. */
  lastSyncAt: number | null;
  setSettings: (patch: Partial<SystemSettings>) => void;
  setLoaded: (val: boolean) => void;
  addNotification: (n: Omit<Notification, 'id'>) => void;
  removeNotification: (id: string) => void;
}

export interface Notification {
  id: string;
  title: string;
  body?: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  duration?: number;
}

export const useSystemStore = create<SystemStore>()(persist((set, get) => ({
  settings: defaultSettings,
  settingsDirty: false,
  isLoaded: false,
  notifications: [],
  lastSyncAt: null,

  setSettings: (patch) =>
    set((s) => ({ settings: { ...s.settings, ...patch }, settingsDirty: true })),

  setLoaded: (val) => set({ isLoaded: val }),

  addNotification: (n) => {
    const id = crypto.randomUUID();
    const notif: Notification = { ...n, id };
    set((s) => ({ notifications: [...s.notifications, notif] }));
    const dur = n.duration ?? 4000;
    if (dur > 0) {
      setTimeout(() => get().removeNotification(id), dur);
    }
  },

  removeNotification: (id) =>
    set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
}), {
  name: 'dasbos:system-settings',
  partialize: state => ({ settings: state.settings, settingsDirty: state.settingsDirty, lastSyncAt: state.lastSyncAt }),
  merge: (stored, current) => {
    const cached = stored as Partial<SystemStore> | undefined;
    return { ...current, ...cached, settings: { ...current.settings, ...cached?.settings } };
  },
}));
