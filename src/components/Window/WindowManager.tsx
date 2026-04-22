import React, { useEffect } from 'react';
import { useWindowStore } from '@/store/window.store';
import { appRegistry } from '@/apps/registry';
import { WindowFrame } from './WindowFrame';

export const WindowManager: React.FC = () => {
  const windows = useWindowStore((s) => s.windows);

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
    <div style={{ position: 'fixed', inset: 0, top: 0, bottom: 48, pointerEvents: 'none', zIndex: 100 }}>
      {windows
        .filter((w) => w.state !== 'minimized' || w.isMinimizing)
        .map((win) => {
          const def = appRegistry[win.appId];
          if (!def) return null;
          const AppComponent = def.component;
          return (
            <WindowFrame key={win.id} window={win}>
              <AppComponent windowId={win.id} {...(win.props ?? {})} />
            </WindowFrame>
          );
        })}
    </div>
  );
};
