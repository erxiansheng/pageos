import React, { useState, useEffect } from 'react';
import { useWindowStore } from '@/store/window.store';
import { StartMenu } from '@/components/StartMenu/StartMenu';
import { SystemTray } from './SystemTray';
import { appRegistry } from '@/apps/registry';

export const Taskbar: React.FC = () => {
  const windows = useWindowStore((s) => s.windows);
  const activeWindowId = useWindowStore((s) => s.activeWindowId);
  const { restoreWindow, minimizeWindow, focusWindow } = useWindowStore();
  const [showStart, setShowStart] = useState(false);

  const runningApps = windows.filter((w) => !w.isClosing);

  // Group by appId so multiple windows of the same app share one taskbar slot.
  const groupsMap = new Map<string, typeof runningApps>();
  for (const w of runningApps) {
    const arr = groupsMap.get(w.appId) ?? [];
    arr.push(w);
    groupsMap.set(w.appId, arr);
  }
  const groups = Array.from(groupsMap.entries());

  const handleTaskClick = (id: string, state: string) => {
    if (state === 'minimized') restoreWindow(id);
    else if (id === activeWindowId) minimizeWindow(id);
    else focusWindow(id);
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Element;
      if (!target.closest('.start-menu') && !target.closest('.start-btn')) {
        setShowStart(false);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, []);

  return (
    <>
      {showStart && <StartMenu onClose={() => setShowStart(false)} />}

      <div
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0,
          height: 'var(--win-taskbar-height)',
          background: 'var(--win-taskbar-bg)',
          backdropFilter: 'var(--win-blur)',
          WebkitBackdropFilter: 'var(--win-blur)',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 9000, gap: 4,
        }}
      >
        <div style={{ flex: 1 }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {/* Start */}
          <button
            className={`taskbar-icon dock-icon start-btn${showStart ? ' active' : ''}`}
            onClick={() => setShowStart((v) => !v)}
            title="开始"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" fill="none">
              <rect x="0" y="0" width="22" height="22" rx="2" fill="#0078D4"/>
              <rect x="26" y="0" width="22" height="22" rx="2" fill="#0078D4"/>
              <rect x="0" y="26" width="22" height="22" rx="2" fill="#0078D4"/>
              <rect x="26" y="26" width="22" height="22" rx="2" fill="#0078D4"/>
            </svg>
          </button>

          {/* Running apps (one slot per appId) */}
          {groups.map(([appId, wins]) => {
            const def = appRegistry[appId];
            if (!def) return null;
            // Active window = topmost non-minimized of this app, otherwise first window
            const visible = wins.filter(w => w.state !== 'minimized').sort((a, b) => b.zIndex - a.zIndex);
            const target = visible[0] ?? wins[0];
            const isActive = target.id === activeWindowId;
            return (
              <button
                key={appId}
                className={`taskbar-icon dock-icon${isActive ? ' active' : ' running'}`}
                title={def.name}
                onClick={() => handleTaskClick(target.id, target.state)}
              >
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{def.icon}</span>
              </button>
            );
          })}
        </div>

        <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
          <SystemTray />
        </div>
      </div>
    </>
  );
};
