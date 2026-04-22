import { useState, useEffect } from 'react';
import { BootScreen } from '@/components/Boot/BootScreen';
import { LoginScreen } from '@/components/Login/LoginScreen';
import { Desktop } from '@/components/Desktop/Desktop';
import { Taskbar } from '@/components/Taskbar/Taskbar';
import { WindowManager } from '@/components/Window/WindowManager';
import { NotificationCenter } from '@/components/Notification/NotificationCenter';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { authApi } from '@/api/auth.api';
import { settingsApi } from '@/api/settings.api';

type Phase = 'boot' | 'login' | 'desktop';

export default function App() {
  const [phase, setPhase] = useState<Phase>('boot');
  const [localFirstRun, setLocalFirstRun] = useState(false);

  const { isAuthenticated, setAuthenticated, setFirstRun } = useAuthStore();
  const { settings, setSettings } = useSystemStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark-theme', settings.theme === 'dark');
  }, [settings.theme]);

  // When login screen causes isAuthenticated to become true, load settings and go to desktop
  useEffect(() => {
    if (isAuthenticated && phase === 'login') {
      settingsApi.get().then(s => { if (s) setSettings(s as any); }).catch(() => {});
      setPhase('desktop');
    }
  }, [isAuthenticated]);

  const handleBootComplete = async () => {
    try {
      const result = await authApi.verify();
      if (result.isFirstRun) {
        setFirstRun(true);
        setLocalFirstRun(true);
        setPhase('login');
      } else if (result.ok && result.token) {
        setAuthenticated(true, result.token);
        try {
          const savedSettings = await settingsApi.get();
          if (savedSettings) setSettings(savedSettings as any);
        } catch { /* use defaults */ }
        setPhase('desktop');
      } else {
        setPhase('login');
      }
    } catch {
      setPhase('login');
    }
  };

  return (
    <>
      {phase === 'boot' && <BootScreen onComplete={handleBootComplete} />}
      {phase === 'login' && <LoginScreen isFirstRun={localFirstRun} />}
      {phase === 'desktop' && (
        <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', position: 'relative' }}>
          <Desktop />
          <WindowManager />
          <Taskbar />
          <NotificationCenter />
        </div>
      )}
    </>
  );
}
