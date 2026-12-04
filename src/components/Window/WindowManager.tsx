import React, { memo, Suspense, useEffect, useRef, useState } from 'react';
import { useWindowStore } from '@/store/window.store';
import { appRegistry } from '@/apps/registry';
import type { WindowInstance } from '@/types/window.types';
import { Sparkles } from 'lucide-react';
import { useOpenApp } from '@/hooks/useOpenApp';
import { WindowFrame } from './WindowFrame';

const ManagedWindow = memo(function ManagedWindow({ window, bounds }: {
  window: WindowInstance;
  bounds: { width: number; height: number; top: number };
}) {
  const AppComponent = appRegistry[window.appId]?.component;
  if (!AppComponent) return null;
  if (window.appId === 'ai-chat') return (
    <aside id="dasbos-assistant-panel" aria-label="AI 助手" className="dasbos-assistant-panel"
      hidden={window.state === 'minimized' || window.isClosing}
      onPointerDown={() => useWindowStore.getState().focusWindow(window.id)}>
      <Suspense fallback={<div className="dasbos-app-loading" role="status">正在打开助手…</div>}>
        <AppComponent windowId={window.id} {...(window.props ?? {})} />
      </Suspense>
    </aside>
  );
  return <WindowFrame window={window} bounds={bounds}>
    <Suspense fallback={<div className="dasbos-app-loading" role="status">正在打开…</div>}>
      <AppComponent windowId={window.id} {...(window.props ?? {})} />
    </Suspense>
  </WindowFrame>;
});

export const WindowManager: React.FC = () => {
  const windows = useWindowStore((s) => s.windows);
  const openApp = useOpenApp();
  const assistant = windows.find(win => win.appId === 'ai-chat' && !win.isClosing);
  const assistantOpen = !!assistant && assistant.state !== 'minimized' && !assistant.isMinimizing;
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
    <div className="dasbos-window-area" ref={workspace}>
      <button type="button" className="dasbos-assistant-launcher" aria-label={assistantOpen ? '收起 AI 助手' : '打开 AI 助手'}
        aria-expanded={assistantOpen} aria-controls={assistant ? 'dasbos-assistant-panel' : undefined}
        onClick={() => {
          if (assistantOpen) useWindowStore.getState().minimizeWindow(assistant.id);
          else openApp('ai-chat');
        }}><Sparkles size={21} /></button>
      {windows.map(win => <ManagedWindow key={win.id} window={win} bounds={bounds} />)}
    </div>
  );
};
