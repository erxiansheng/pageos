import { create } from 'zustand';

export interface SystemSettings {
  theme: 'light' | 'dark';
  wallpaper: string;
  accentColor: string;
  username: string;
  aiProvider: 'openai' | 'cloudflare' | 'gemini' | 'custom';
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl: string;
  aiAccountId: string; // for Cloudflare AI
  volume: number;
  /** Background sync interval in seconds. 0 disables auto-sync. Default 30. */
  syncIntervalSec: number;
}

const defaultSettings: SystemSettings = {
  theme: 'light',
  wallpaper: 'default',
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

export const useSystemStore = create<SystemStore>((set, get) => ({
  settings: defaultSettings,
  isLoaded: false,
  notifications: [],
  lastSyncAt: null,

  setSettings: (patch) =>
    set((s) => ({ settings: { ...s.settings, ...patch } })),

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
}));
