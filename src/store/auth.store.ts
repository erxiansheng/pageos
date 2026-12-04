import { create } from 'zustand';

const SYNC_CONSENT = 'dasbos:sync-consent';

interface AuthState {
  isAuthenticated: boolean;
  sessionToken: string | null;
  loginOpen: boolean;
  openLogin: () => void;
  closeLogin: () => void;
  setAuthenticated: (token?: string) => void;
  logout: () => void;
}

export function hasSyncConsent() {
  try { return sessionStorage.getItem(SYNC_CONSENT) === '1'; }
  catch { return false; }
}

function rememberConsent(enabled: boolean) {
  try {
    if (enabled) sessionStorage.setItem(SYNC_CONSENT, '1');
    else sessionStorage.removeItem(SYNC_CONSENT);
  } catch { /* Sync remains available for this page. */ }
}

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated: false,
  sessionToken: null,
  loginOpen: false,
  openLogin: () => set({ loginOpen: true }),
  closeLogin: () => set({ loginOpen: false }),
  setAuthenticated: (token) => {
    rememberConsent(true);
    set({ isAuthenticated: true, sessionToken: token ?? null, loginOpen: false });
  },
  logout: () => {
    rememberConsent(false);
    set({ isAuthenticated: false, sessionToken: null, loginOpen: false });
  },
}));
