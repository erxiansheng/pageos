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

  async verify(): Promise<{ ok: boolean; isFirstRun?: boolean; token?: string }> {
    const res = await fetch('/api/auth/verify', { credentials: 'include' });
    if (!res.ok) return { ok: false };
    return res.json();
  },

  async setPassword(password: string): Promise<{ ok: boolean; error?: string }> {
    const res = await fetch('/api/auth/set-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
      credentials: 'include',
    });
    return res.json();
  },
};
