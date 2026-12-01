import { useSystemStore, type SystemSettings } from '@/store/system.store';

const cloudKeys = ['theme', 'desktopStyle', 'wallpaper', 'accentColor', 'username', 'volume', 'syncIntervalSec'] as const;

function cloudSettings(settings: Partial<SystemSettings>) {
  return Object.fromEntries(cloudKeys.filter(key => settings[key] !== undefined).map(key => [key, settings[key]])) as Partial<SystemSettings>;
}

export async function syncSettings(signal: AbortSignal) {
  const { settings, settingsDirty } = useSystemStore.getState();
  const response = await fetch('/api/settings', settingsDirty ? {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cloudSettings(settings)), signal,
  } : { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('系统设置同步失败');
  const data = await response.json();
  signal.throwIfAborted();
  useSystemStore.setState(state => state.settings !== settings ? state : {
    settings: settingsDirty ? state.settings : { ...state.settings, ...cloudSettings(data.settings ?? {}) },
    settingsDirty: false,
  });
}
