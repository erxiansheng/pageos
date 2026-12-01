import React from 'react';
import { useSystemStore } from '@/store/system.store';
import { X } from 'lucide-react';

export const NotificationCenter: React.FC = () => {
  const { notifications, removeNotification } = useSystemStore();

  return (
    <div className="pageos-notification-center" style={{
      position: 'fixed', bottom: 56, right: 12,
      display: 'flex', flexDirection: 'column', gap: 8,
      zIndex: 9900, pointerEvents: 'none',
    }}>
      {notifications.map((n) => (
        <div
          key={n.id}
          className="notif-in"
          style={{
            pointerEvents: 'auto',
            width: 320,
            background: 'var(--win-surface)',
            backdropFilter: 'var(--win-blur)',
            WebkitBackdropFilter: 'var(--win-blur)',
            border: '1px solid var(--win-surface-stroke)',
            borderRadius: 8,
            boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
            padding: '12px 14px',
            display: 'flex', gap: 10, alignItems: 'flex-start',
            borderLeft: `3px solid ${
              n.type === 'error' ? '#c42b1c'
              : n.type === 'warning' ? '#f7a800'
              : n.type === 'success' ? '#0f7b0f'
              : '#0078d4'
            }`,
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--win-text)' }}>{n.title}</div>
            {n.body && <div style={{ fontSize: 12, color: 'var(--win-text-secondary)', marginTop: 2 }}>{n.body}</div>}
          </div>
          <button
            onClick={() => removeNotification(n.id)}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text-secondary)', padding: 2 }}
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
};
