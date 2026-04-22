import React, { useState, useEffect } from 'react';
import { useWindowStore } from '@/store/window.store';
import { useOpenApp } from '@/hooks/useOpenApp';
import { StartMenu } from '@/components/StartMenu/StartMenu';
import { SystemTray } from './SystemTray';

export const Taskbar: React.FC = () => {
  const windows = useWindowStore((s) => s.windows);
  const activeWindowId = useWindowStore((s) => s.activeWindowId);
  const { restoreWindow, minimizeWindow, focusWindow } = useWindowStore();
  const [showStart, setShowStart] = useState(false);
  const openApp = useOpenApp();

  const runningApps = windows.filter((w) => !w.isClosing);

  const handleTaskClick = (id: string, state: string) => {
    if (state === 'minimized') {
      restoreWindow(id);
    } else if (id === activeWindowId) {
      minimizeWindow(id);
    } else {
      focusWindow(id);
    }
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
          zIndex: 9000,
          gap: 4,
        }}
      >
        {/* Left spacer */}
        <div style={{ flex: 1 }} />

        {/* Center: Start + pinned + running apps */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {/* Start button */}
          <button
            className={`taskbar-icon start-btn${showStart ? ' active' : ''}`}
            onClick={() => setShowStart((v) => !v)}
            title="开始"
          >
            <svg width="16" height="16" viewBox="0 0 48 48" fill="none">
              <rect x="0" y="0" width="22" height="22" rx="2" fill="#0078D4"/>
              <rect x="26" y="0" width="22" height="22" rx="2" fill="#0078D4"/>
              <rect x="0" y="26" width="22" height="22" rx="2" fill="#0078D4"/>
              <rect x="26" y="26" width="22" height="22" rx="2" fill="#0078D4"/>
            </svg>
          </button>

          {/* Search */}
          <button
            className="taskbar-icon"
            title="搜索"
            onClick={() => setShowStart(true)}
            style={{ width: 'auto', padding: '0 10px', gap: 6, display: 'flex', borderRadius: 6 }}
          >
            <span style={{ fontSize: 14 }}>🔍</span>
            <span style={{ color: 'rgba(255,255,255,0.6)', fontSize: 13 }}>搜索</span>
          </button>

          {/* Pinned apps */}
          {[
            { id: 'file-explorer', icon: '💻', label: '文件资源管理器' },
            { id: 'notepad',       icon: '📝', label: '记事本' },
            { id: 'browser',       icon: '🌐', label: '浏览器' },
            { id: 'vscode',        icon: '💻', label: 'VS Code' },
            { id: 'sticky-notes',  icon: '📌', label: '便签' },
            { id: 'media-player',  icon: '🎵', label: '媒体播放器' },
            { id: 'ai-chat',       icon: '🤖', label: 'AI 助手' },
            { id: 'terminal',      icon: '⌨️', label: '终端' },
          ].map(({ id, icon, label }) => {
            const running = runningApps.find((w) => w.appId === id);
            const isActive = running && running.id === activeWindowId;
            return (
              <button
                key={id}
                className={`taskbar-icon dock-icon${isActive ? ' active' : running ? ' running' : ''}`}
                title={label}
                onClick={() => running ? handleTaskClick(running.id, running.state) : openApp(id)}
              >
                <span style={{ fontSize: 18 }}>{icon}</span>
              </button>
            );
          })}

          {/* Divider for running apps not in pinned list */}
          {runningApps.some(
            (w) => !['file-explorer','notepad','browser','vscode','sticky-notes','media-player','ai-chat','terminal'].includes(w.appId)
          ) && (
            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)', margin: '0 4px' }} />
          )}

          {runningApps
            .filter((w) => !['file-explorer','notepad','browser','vscode','sticky-notes','media-player','ai-chat','terminal'].includes(w.appId))
            .map((win) => (
              <button
                key={win.id}
                className={`taskbar-icon dock-icon${win.id === activeWindowId ? ' active' : ' running'}`}
                title={win.title}
                onClick={() => handleTaskClick(win.id, win.state)}
              >
                <span style={{ fontSize: 18 }}>{win.icon}</span>
              </button>
            ))}
        </div>

        {/* Right: System Tray */}
        <div style={{ flex: 1, display: 'flex', justifyContent: 'flex-end' }}>
          <SystemTray />
        </div>
      </div>
    </>
  );
};
