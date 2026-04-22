import React, { useState } from 'react';
import { useOpenApp } from '@/hooks/useOpenApp';
import { authApi } from '@/api/auth.api';
import { useAuthStore } from '@/store/auth.store';
import { Search } from 'lucide-react';

const APPS = [
  { id: 'file-explorer', icon: '💻', label: '文件资源管理器' },
  { id: 'notepad',       icon: '📝', label: '记事本' },
  { id: 'image-viewer',  icon: '🖼️', label: '图片查看器' },
  { id: 'calculator',    icon: '🧮', label: '计算器' },
  { id: 'settings',      icon: '⚙️', label: '系统设置' },
  { id: 'browser',       icon: '🌐', label: '浏览器' },
  { id: 'ai-chat',       icon: '🤖', label: 'AI 助手' },
  { id: 'terminal',      icon: '⌨️', label: '终端' },
  { id: 'media-player',  icon: '🎵', label: '音视频播放器' },
];

interface Props {
  onClose: () => void;
}

export const StartMenu: React.FC<Props> = ({ onClose }) => {
  const [query, setQuery] = useState('');
  const openApp = useOpenApp();
  const logout = useAuthStore((s) => s.logout);

  const filtered = APPS.filter((a) =>
    a.label.toLowerCase().includes(query.toLowerCase()) ||
    a.id.toLowerCase().includes(query.toLowerCase())
  );

  const handleOpen = (id: string) => {
    openApp(id);
    onClose();
  };

  const handleLogout = async () => {
    await authApi.logout();
    logout();
    onClose();
  };

  return (
    <div
      className="start-menu startmenu-in"
      style={{
        position: 'fixed', bottom: 54, left: '50%',
        transform: 'translateX(-50%)',
        width: 620, maxHeight: 580,
        background: 'var(--win-surface)',
        backdropFilter: 'var(--win-blur)',
        WebkitBackdropFilter: 'var(--win-blur)',
        border: '1px solid var(--win-surface-stroke)',
        borderRadius: 12,
        boxShadow: '0 16px 64px rgba(0,0,0,0.25)',
        zIndex: 9500,
        display: 'flex', flexDirection: 'column',
        overflow: 'hidden',
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Search bar */}
      <div style={{ padding: '16px 20px 8px' }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10,
          background: 'rgba(128,128,128,0.1)',
          border: '1px solid var(--win-surface-stroke)',
          borderRadius: 24, padding: '8px 16px',
        }}>
          <Search size={16} style={{ opacity: 0.5, color: 'var(--win-text)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索应用、文件..."
            autoFocus
            style={{
              flex: 1, border: 'none', background: 'transparent',
              color: 'var(--win-text)', fontSize: 14, outline: 'none',
            }}
          />
        </div>
      </div>

      {/* Pinned apps grid */}
      <div style={{ padding: '8px 20px', flex: 1, overflowY: 'auto' }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--win-text-secondary)', marginBottom: 10 }}>
          {query ? `搜索结果` : '固定应用'}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 4 }}>
          {(query ? filtered : APPS).map((app) => (
            <button
              key={app.id}
              onClick={() => handleOpen(app.id)}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                gap: 6, padding: '12px 8px', borderRadius: 8, border: 'none',
                background: 'transparent', cursor: 'pointer',
                color: 'var(--win-text)', transition: 'background 0.1s',
              }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(128,128,128,0.1)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
            >
              <span style={{ fontSize: 28 }}>{app.icon}</span>
              <span style={{ fontSize: 11, textAlign: 'center', lineHeight: '14px' }}>{app.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom bar */}
      <div style={{
        padding: '10px 20px',
        borderTop: '1px solid var(--win-surface-stroke)',
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      }}>
        <button
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            background: 'transparent', border: 'none', cursor: 'pointer',
            color: 'var(--win-text)', padding: '6px 10px', borderRadius: 6,
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(128,128,128,0.1)')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        >
          <span style={{ fontSize: 20 }}>👤</span>
          <span style={{ fontSize: 13 }}>User</span>
        </button>

        <button
          onClick={handleLogout}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: 'transparent', border: 'none', cursor: 'pointer',
            color: 'var(--win-text)', padding: '6px 10px', borderRadius: 6,
            fontSize: 13,
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(196,43,28,0.1)')}
          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
          title="关机/注销"
        >
          <span>⏻</span>
          <span>注销</span>
        </button>
      </div>
    </div>
  );
};
