import { useWindowStore } from '@/store/window.store';
import { appRegistry } from '@/apps/registry';
import type { AppDefinition } from '@/types/app.types';

export function useOpenApp() {
  const openWindow = useWindowStore((s) => s.openWindow);

  return function openApp(appId: string, props?: Record<string, unknown>) {
    const def: AppDefinition | undefined = appRegistry[appId];
    if (!def) return;
    const w = window.innerWidth;
    const h = window.innerHeight - 48; // subtract taskbar

    const width = Math.min(def.defaultWidth, w - 80);
    const height = Math.min(def.defaultHeight, h - 60);
    const x = Math.floor((w - width) / 2);
    const y = Math.floor((h - height) / 2);

    openWindow(appId, def.name, def.icon, { x, y, width, height }, props, def.singleton);
  };
}
