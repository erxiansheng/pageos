export const authApi = {
  async login(password: string): Promise<{ ok: boolean; token?: string; error?: string }> {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
      credentials: 'include',
    });
    return res.json();
  },

  async logout(): Promise<void> {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
  },

  async verify(): Promise<{ ok: boolean; isFirstRun?: boolean; token?: string; error?: string }> {
    try {
      const res = await fetch('/api/auth/verify', { credentials: 'include' });
      // Always try to parse JSON – even on non-2xx the server returns
      // a structured error with isFirstRun info.
      const data = await res.json().catch(() => null);
      if (!data) return { ok: false, error: `HTTP ${res.status}` };
      return data;
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'network error' };
    }
  },

  async setPassword(password: string, setupKey?: string): Promise<{ ok: boolean; error?: string }> {
    const res = await fetch('/api/auth/set-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, setupKey }),
      credentials: 'include',
    });
    return res.json();
  },
};
