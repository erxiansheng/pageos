import React, { useState, useEffect } from 'react';
import type { WindowInstance } from '@/types/window.types';
import { Minus, Square, X, Maximize2, Maximize } from 'lucide-react';
import { useSystemStore } from '@/store/system.store';

interface Props {
  window: WindowInstance;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  isMaximized: boolean;
}

export const TitleBar: React.FC<Props> = ({
  window: win, onPointerDown, onClose, onMinimize, onMaximize, isMaximized
}) => {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const mac = useSystemStore(state => state.settings.desktopStyle !== 'windows');

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.warn('Fullscreen toggle failed:', err);
    }
  };

  if (mac) return (
    <div className="mac-titlebar" onPointerDown={onPointerDown} onDoubleClick={onMaximize}>
      <div className="mac-window-controls" onPointerDown={event => event.stopPropagation()}
        onClick={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
        <button className="mac-window-control close" title="关闭" aria-label="关闭" onClick={onClose}><X size={10} /></button>
        <button className="mac-window-control minimize" title="最小化" aria-label="最小化" onClick={onMinimize}><Minus size={10} /></button>
        <button className="mac-window-control zoom" title={isMaximized ? '还原' : '缩放'} aria-label={isMaximized ? '还原' : '缩放'} onClick={onMaximize}>
          {isMaximized ? <Square size={9} /> : <Maximize2 size={9} />}
        </button>
      </div>
      <div className="mac-titlebar-app">
        <span className="titlebar-app-icon" aria-hidden="true">{win.icon}</span><span>{win.title}</span>
      </div>
    </div>
  );

  return (
    <div
      style={{
        height: 32,
        display: 'flex',
        alignItems: 'center',
        background: 'var(--window-background)',
        backdropFilter: 'var(--win-blur)',
        WebkitBackdropFilter: 'var(--win-blur)',
        borderBottom: '1px solid var(--win-surface-stroke)',
        cursor: 'move',
        flexShrink: 0,
        userSelect: 'none',
        touchAction: 'none',
      }}
      onPointerDown={onPointerDown}
      onDoubleClick={onMaximize}
    >
      {/* Icon + Title */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, paddingLeft: 12, overflow: 'hidden' }}>
        <span className="titlebar-app-icon" aria-hidden="true">{win.icon}</span>
        <span style={{
          fontSize: 12, color: 'var(--win-text)', fontWeight: 400,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {win.title}
        </span>
      </div>

      {/* Window controls */}
      <div style={{ display: 'flex', alignItems: 'center' }} onPointerDown={(e) => e.stopPropagation()}>
        <button className="titlebar-btn" onClick={toggleFullscreen} title={isFullscreen ? '退出全屏 (F11)' : '全屏 (F11)'}>
          <Maximize size={11} />
        </button>
        <button className="titlebar-btn" onClick={onMinimize} title="最小化">
          <Minus size={10} />
        </button>
        <button className="titlebar-btn" onClick={onMaximize} title={isMaximized ? '还原' : '最大化'}>
          {isMaximized ? <Square size={10} /> : <Maximize2 size={10} />}
        </button>
        <button className="titlebar-btn close-btn" onClick={onClose} title="关闭">
          <X size={11} />
        </button>
      </div>
    </div>
  );
};
