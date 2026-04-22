import React from 'react';
import type { WindowInstance } from '@/types/window.types';
import { Minus, Square, X, Maximize2 } from 'lucide-react';

interface Props {
  window: WindowInstance;
  onMouseDown: (e: React.MouseEvent) => void;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  isMaximized: boolean;
}

export const TitleBar: React.FC<Props> = ({
  window: win, onMouseDown, onClose, onMinimize, onMaximize, isMaximized
}) => {
  return (
    <div
      style={{
        height: 32,
        display: 'flex',
        alignItems: 'center',
        background: 'var(--win-surface)',
        backdropFilter: 'var(--win-blur)',
        WebkitBackdropFilter: 'var(--win-blur)',
        borderBottom: '1px solid var(--win-surface-stroke)',
        cursor: 'move',
        flexShrink: 0,
        userSelect: 'none',
      }}
      onMouseDown={onMouseDown}
      onDoubleClick={onMaximize}
    >
      {/* Icon + Title */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 12, overflow: 'hidden' }}>
        <span style={{ fontSize: 14 }}>{win.icon}</span>
        <span style={{
          fontSize: 12, color: 'var(--win-text)', fontWeight: 400,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}>
          {win.title}
        </span>
      </div>

      {/* Window controls */}
      <div style={{ display: 'flex', alignItems: 'center' }} onMouseDown={(e) => e.stopPropagation()}>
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
