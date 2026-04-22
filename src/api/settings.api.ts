import type { SystemSettings } from '@/store/system.store';

export const settingsApi = {
  /** Returns the saved settings object, or null if nothing saved / request failed. */
  async get(): Promise<Partial<SystemSettings> | null> {
    try {
      const res = await fetch('/api/settings', { credentials: 'include' });
      if (!res.ok) return null;
      const data = await res.json();
      // backend shape: { ok: true, settings: {...} | null }
      return data?.settings ?? null;
    } catch {
      return null;
    }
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
