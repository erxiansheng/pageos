import { useEffect, useLayoutEffect } from 'react';
import { LoginScreen } from '@/components/Login/LoginScreen';
import { Desktop } from '@/components/Desktop/Desktop';
import { Taskbar } from '@/components/Taskbar/Taskbar';
import { MacDesktopControls } from '@/components/Taskbar/MacDesktopControls';
import { WindowManager } from '@/components/Window/WindowManager';
import { NotificationCenter } from '@/components/Notification/NotificationCenter';
import { ModalProvider } from '@/components/Modal/Modal';
import { hasSyncConsent, useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { authApi } from '@/api/auth.api';
import { startSyncManager } from '@/lib/syncManager';

export default function App() {
  const theme = useSystemStore(state => state.settings.theme);
  const mac = useSystemStore(state => state.settings.desktopStyle !== 'windows');
  const { isAuthenticated, loginOpen } = useAuthStore();

  useLayoutEffect(() => {
    document.documentElement.classList.toggle('dark-theme', theme === 'dark');
    document.documentElement.dataset.desktopStyle = mac ? 'mac' : 'windows';
  }, [theme, mac]);

  useEffect(() => {
    if (!hasSyncConsent()) return;
    let active = true;
    void authApi.verify().then(result => {
      if (active && result.ok && hasSyncConsent()) useAuthStore.getState().setAuthenticated(result.token);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (isAuthenticated) return startSyncManager();
  }, [isAuthenticated]);

  return (
    <ModalProvider>
      <div style={{ width: '100vw', height: '100vh', overflow: 'hidden', position: 'relative' }}>
        <Desktop />
        <WindowManager />
        {mac ? <MacDesktopControls /> : <Taskbar />}
        <NotificationCenter />
      </div>
      {loginOpen && <LoginScreen />}
    </ModalProvider>
  );
}
