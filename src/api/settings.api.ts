import type { SystemSettings } from '@/store/system.store';

export const settingsApi = {
  async get(): Promise<Partial<SystemSettings> & { exists: boolean }> {
    const res = await fetch('/api/settings', { credentials: 'include' });
    if (!res.ok) return { exists: false };
    return res.json();
  },

  async set(settings: Partial<SystemSettings>): Promise<boolean> {
    const res = await fetch('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings),
      credentials: 'include',
    });
    return res.ok;
  },
};
