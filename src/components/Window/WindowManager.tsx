import React, { useEffect, useRef, useState } from 'react';
import { useWindowStore } from '@/store/window.store';
import { appRegistry } from '@/apps/registry';
import { WindowFrame } from './WindowFrame';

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
      {windows
        .map((win) => {
          const def = appRegistry[win.appId];
          if (!def) return null;
          const AppComponent = def.component;
          return (
            <WindowFrame key={win.id} window={win} bounds={bounds}>
              <AppComponent windowId={win.id} {...(win.props ?? {})} />
            </WindowFrame>
          );
        })}
    </div>
  );
};
