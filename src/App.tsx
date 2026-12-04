import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LoginScreen } from '@/components/Login/LoginScreen';
import { Desktop } from '@/components/Desktop/Desktop';
import { Taskbar } from '@/components/Taskbar/Taskbar';
import { MacDesktopControls } from '@/components/Taskbar/MacDesktopControls';
import { WindowManager } from '@/components/Window/WindowManager';
import { NotificationCenter } from '@/components/Notification/NotificationCenter';
import { ModalProvider, useModal } from '@/components/Modal/Modal';
import { hasSyncConsent, useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { authApi } from '@/api/auth.api';
import { startSyncManager } from '@/lib/syncManager';

import { SessionControls } from '@/components/SystemSession/sessionControls';
import { GUIDE_KEY, Startup, WelcomeGuide, type Phase } from '@/components/SystemSession/Startup';
import { useWindowStore } from '@/store/window.store';

export default function App() {
  return <ModalProvider><DesktopSession /></ModalProvider>;
}

function DesktopSession() {
  const [phase, setPhase] = useState<Phase>('starting');
  const [guide, setGuide] = useState<number>();
  const [seen, setSeen] = useState(() => {
    try { return localStorage.getItem(GUIDE_KEY) === '1'; }
    catch { return false; }
  });
  const [target, setTarget] = useState<'off' | 'starting'>('off');
  const pending = useRef(false);
  const modal = useModal();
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
    if (isAuthenticated && phase === 'desktop') return startSyncManager();
  }, [isAuthenticated, phase]);

  useEffect(() => {
    if (phase !== 'starting' && phase !== 'stopping') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => {
      if (phase === 'starting') {
        setPhase('desktop');
        if (!seen) setGuide(0);
      } else {
        useWindowStore.getState().resetSession();
        useAuthStore.getState().closeLogin();
        setPhase(target);
      }
    }, reduced ? 40 : phase === 'starting' ? 1500 : 490);
    return () => window.clearTimeout(timer);
  }, [phase, seen, target]);

  async function power(action: 'shutdown' | 'restart') {
    if (phase !== 'desktop' || pending.current) return;
    pending.current = true;
    try {
      const label = action === 'restart' ? '重启' : '关机';
      if (useWindowStore.getState().windows.length &&
        !await modal.confirm('打开的应用窗口将关闭。请先保存正在编辑的内容。', {
          title: label + ' PageOS', okText: label,
        })) return;
      setTarget(action === 'restart' ? 'starting' : 'off');
      setPhase('stopping');
    } finally { pending.current = false; }
  }

  function finishGuide() {
    try { localStorage.setItem(GUIDE_KEY, '1'); } catch { /* current tab still remembers */ }
    setSeen(true);
    setGuide(undefined);
  }

  return (
    <SessionControls.Provider value={{ showGuide: () => setGuide(0), power }}>
      {(phase === 'desktop' || phase === 'stopping') &&
        <div className="pageos-desktop-session" data-entered inert={phase === 'stopping'}>
          <Desktop />
          <WindowManager />
          {mac ? <MacDesktopControls /> : <Taskbar />}
          <NotificationCenter />
        </div>}
      {phase === 'desktop' && loginOpen && <LoginScreen />}
      {phase === 'desktop' && guide !== undefined && <WelcomeGuide step={guide} setStep={setGuide} finish={finishGuide} />}
      {phase !== 'desktop' && <Startup phase={phase} onPower={() => setPhase('starting')} />}
    </SessionControls.Provider>
  );
}
