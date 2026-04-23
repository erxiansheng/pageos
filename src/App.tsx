import { useState, useEffect } from 'react';
import { BootScreen } from '@/components/Boot/BootScreen';
import { LoginScreen } from '@/components/Login/LoginScreen';
import { Desktop } from '@/components/Desktop/Desktop';
import { Taskbar } from '@/components/Taskbar/Taskbar';
import { WindowManager } from '@/components/Window/WindowManager';
import { NotificationCenter } from '@/components/Notification/NotificationCenter';
import { ModalProvider } from '@/components/Modal/Modal';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { authApi } from '@/api/auth.api';
import { settingsApi } from '@/api/settings.api';
import { hydrateFromIDB, preloadAll, startSyncManager } from '@/lib/syncManager';

type Phase = 'boot' | 'login' | 'desktop';

export default function App() {
  const [phase, setPhase] = useState<Phase>('boot');
  const [localFirstRun, setLocalFirstRun] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const { isAuthenticated, setAuthenticated, setFirstRun } = useAuthStore();
  const { settings, setSettings } = useSystemStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark-theme', settings.theme === 'dark');
  }, [settings.theme]);

  // When login screen causes isAuthenticated to become true, load settings and go to desktop
  useEffect(() => {
    if (isAuthenticated && phase === 'login') {
      settingsApi.get()
        .then(s => { if (s) setSettings(s); })
        .catch(() => {});
      // Hydrate from IDB instantly, then preload from server in the background.
      hydrateFromIDB().then(() => preloadAll());
      startSyncManager();
      setPhase('desktop');
    }
  }, [isAuthenticated, phase, setSettings]);

  const handleBootComplete = async () => {
    const result = await authApi.verify();

    if (result.error) {
      // backend unreachable / KV not bound — surface clear message
      setBootError(result.error);
    }

    if (result.ok && result.token) {
      setAuthenticated(true, result.token);
      const savedSettings = await settingsApi.get();
      if (savedSettings) setSettings(savedSettings);
      // Hydrate cache from IDB so the desktop renders immediately, then refresh.
      await hydrateFromIDB();
      preloadAll();
      startSyncManager();
      setPhase('desktop');
      return;
    }

    // Not authenticated. If verify says first-run OR backend is unreachable
    // (no isFirstRun signal at all), default to first-run UI so the user
    // can at least set up a password instead of being stuck on a blank login.
    const firstRun = result.isFirstRun === true || (result.error !== undefined && result.isFirstRun !== false);
    setFirstRun(firstRun);
    setLocalFirstRun(firstRun);
    setPhase('login');
  };

  return (
    <ModalProvider>
      {phase === 'boot' && <BootScreen onComplete={handleBootComplete} />}
      {phase === 'login' && <LoginScreen isFirstRun={localFirstRun} bootError={bootError} />}
      {phase === 'desktop' && (
        <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', position: 'relative' }}>
          <Desktop />
          <WindowManager />
          <Taskbar />
          <NotificationCenter />
        </div>
      )}
    </ModalProvider>
  );
}
