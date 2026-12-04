import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ContextMenuItem } from '@/hooks/useContextMenu';

interface Props {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenu: React.FC<Props> = ({ x, y, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    function place() {
      const rect = menuRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
      setPosition({
        left: Math.max(4, x + rect.width + 4 <= width ? x : Math.min(width - rect.width - 4, x - rect.width - 8)),
        top: Math.max(4, Math.min(y, height - rect.height - 4)),
      });
    }
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [x, y, items]);

  return createPortal(
    <div
      ref={menuRef}
      className="context-menu"
      style={{ position: 'fixed', ...position }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {items.map((item, i) => {
        if (item.divider) {
          return <div key={i} className="context-menu-divider" />;
        }
        return (
          <button
            type="button"
            disabled={item.disabled}
            key={i}
            className={`context-menu-item${item.danger ? ' danger' : ''}${item.disabled ? ' opacity-40 pointer-events-none' : ''}`}
            onClick={() => {
              if (!item.disabled) {
                item.onClick?.();
                onClose();
              }
            }}
          >
            {item.icon && <span style={{ width: 16, display: 'flex', alignItems: 'center' }}>{item.icon}</span>}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>, document.body,
  );
};
