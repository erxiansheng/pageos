import { create } from 'zustand';

interface AuthState {
  isAuthenticated: boolean;
  isFirstRun: boolean;
  sessionToken: string | null;
  setAuthenticated: (val: boolean, token?: string) => void;
  setFirstRun: (val: boolean) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated: false,
  isFirstRun: false,
  sessionToken: null,
  setAuthenticated: (val, token) =>
    set({ isAuthenticated: val, sessionToken: token ?? null }),
  setFirstRun: (val) => set({ isFirstRun: val }),
  logout: () => set({ isAuthenticated: false, sessionToken: null }),
}));
