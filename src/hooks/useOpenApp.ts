import { useCallback } from 'react';
import { useWindowStore } from '@/store/window.store';
import { appRegistry } from '@/apps/registry';
import type { AppDefinition } from '@/types/app.types';

export function useOpenApp() {
  const openWindow = useWindowStore((s) => s.openWindow);

  return useCallback(function openApp(appId: string, props?: Record<string, unknown>) {
    const def: AppDefinition | undefined = appRegistry[appId];
    if (!def) return;
    const file = props?.initialFile as { uuid?: string } | undefined;
    if (file?.uuid) {
      const store = useWindowStore.getState();
      const existing = store.windows.find(win => !win.isClosing && win.appId === appId &&
        (win.props?.initialFile as { uuid?: string } | undefined)?.uuid === file.uuid);
      if (existing) {
        if (existing.state === 'minimized' || existing.isMinimizing) store.restoreWindow(existing.id);
        else store.focusWindow(existing.id);
        return existing.id;
      }
    }
    const workspace = document.querySelector('.pageos-window-area');
    const w = workspace?.clientWidth ?? window.innerWidth;
    const h = workspace?.clientHeight ?? window.innerHeight - 48;

    const width = Math.min(def.defaultWidth, Math.max(w - 80, Math.min(280, w)));
    const height = Math.min(def.defaultHeight, Math.max(h - 60, Math.min(200, h)));
    const x = Math.floor((w - width) / 2);
    const y = Math.floor((h - height) / 2);

    return openWindow(appId, def.name, def.icon, { x, y, width, height }, props, def.singleton);
  }, [openWindow]);
}
