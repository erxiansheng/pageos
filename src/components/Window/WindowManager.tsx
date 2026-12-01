import React, { memo, Suspense, useEffect, useRef, useState } from 'react';
import { useWindowStore } from '@/store/window.store';
import { appRegistry } from '@/apps/registry';
import type { WindowInstance } from '@/types/window.types';
import { WindowFrame } from './WindowFrame';

const ManagedWindow = memo(function ManagedWindow({ window, bounds }: {
  window: WindowInstance;
  bounds: { width: number; height: number; top: number };
}) {
  const AppComponent = appRegistry[window.appId]?.component;
  if (!AppComponent) return null;
  return <WindowFrame window={window} bounds={bounds}>
    <Suspense fallback={<div className="pageos-app-loading" role="status">正在打开…</div>}>
      <AppComponent windowId={window.id} {...(window.props ?? {})} />
    </Suspense>
  </WindowFrame>;
});

export const WindowManager: React.FC = () => {
  const windows = useWindowStore((s) => s.windows);
  const workspace = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight, top: 0 });

  useEffect(() => {
    const element = workspace.current;
    if (!element) return;
    const measure = () => setBounds({ width: element.clientWidth, height: element.clientHeight, top: element.getBoundingClientRect().top });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Keyboard shortcut: Alt+F4 close active window
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.altKey && e.key === 'F4') {
        const active = useWindowStore.getState().activeWindowId;
        if (active) useWindowStore.getState().closeWindow(active);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <div className="pageos-window-area" ref={workspace}>
      {windows.map(win => <ManagedWindow key={win.id} window={win} bounds={bounds} />)}
    </div>
  );
};
