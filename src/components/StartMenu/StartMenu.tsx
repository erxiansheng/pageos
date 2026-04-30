import React, { useState } from 'react';
import { useOpenApp } from '@/hooks/useOpenApp';
import { authApi } from '@/api/auth.api';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { fsApi } from '@/api/fs.api';
import { appRegistry } from '@/apps/registry';
import { modal } from '@/components/Modal/Modal';
import { fsBus } from '@/lib/fsBus';
import { Search, Power, Pin } from 'lucide-react';

interface Props {
  onClose: () => void;
}

const DEFAULT_PINNED = [
  'file-explorer', 'notepad', 'browser', 'vscode', 'sticky-notes',
  'arcade-hall', 'cs16', 'star-hunter',
  'wps-word', 'wps-excel',
  'media-player', 'image-viewer', 'ai-chat', 'terminal', 'calculator', 'settings',
];

export const StartMenu: React.FC<Props> = ({ onClose }) => {
  const [query, setQuery] = useState('');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; appId: string } | null>(null);
  const openApp = useOpenApp();
  const logout = useAuthStore((s) => s.logout);
  const settings = useSystemStore((s) => s.settings);
  const addNotification = useSystemStore((s) => s.addNotification);

  const allApps = Object.values(appRegistry);
  const pinnedApps = DEFAULT_PINNED.map((id) => appRegistry[id]).filter(Boolean);

  const list = query
    ? allApps.filter((a) => a.name.toLowerCase().includes(query.toLowerCase()) || a.id.includes(query.toLowerCase()))
    : pinnedApps;

  const handleOpen = (id: string) => { openApp(id); onClose(); };

  const handleLogout = async () => {
    if (!(await modal.confirm('确定要注销并返回登录界面？', { title: '注销', danger: true, okText: '注销' }))) return;
    await authApi.logout();
    logout();
    onClose();
  };

  const sendToDesktop = async (appId: string) => {
    const def = appRegistry[appId];
    if (!def) return;
    const meta = await fsApi.create('/Desktop', `${def.name}.lnk`, 'file', 'application/x-pageos-shortcut');
    if (meta) {
      const ok = await fsApi.write(meta.uuid, JSON.stringify({ appId, name: def.name }));
      if (ok) {
        fsBus.emit('/Desktop');
        addNotification({ title: '已发送到桌面', body: `${def.name} 快捷方式已创建`, type: 'success' });
      } else {
        // rollback if write failed so we don't leave a broken shortcut
        await fsApi.delete(meta.uuid);
        addNotification({ title: '创建失败', body: '快捷方式写入失败，请重试', type: 'error' });
      }
    } else {
      addNotification({ title: '创建失败', body: '请检查桌面权限', type: 'error' });
    }
    setCtxMenu(null);
    onClose();
  };

  const handleAppRightClick = (e: React.MouseEvent, appId: string) => {
    e.preventDefault(); e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, appId });
  };

  const username = settings.username || 'User';
  const userInitial = username.charAt(0).toUpperCase();

  return (
    <>
      <div
        className="start-menu startmenu-in"
        style={{
          position: 'fixed', bottom: 54, left: '50%',
          transform: 'translateX(-50%)',
          width: 640, maxHeight: 600,
          background: 'var(--win-surface)',
          backdropFilter: 'var(--win-blur)',
          WebkitBackdropFilter: 'var(--win-blur)',
          border: '1px solid var(--win-surface-stroke)',
          borderRadius: 12,
          boxShadow: '0 16px 64px rgba(0,0,0,0.35)',
          zIndex: 9500,
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={{ padding: '18px 22px 10px' }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            background: 'rgba(128,128,128,0.12)',
            border: '1px solid var(--win-surface-stroke)',
            borderRadius: 24, padding: '8px 16px',
          }}>
            <Search size={16} style={{ opacity: 0.6, color: 'var(--win-text)' }} />
            <input
              type="text" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索应用、文件…" autoFocus
              style={{ flex: 1, border: 'none', background: 'transparent', color: 'var(--win-text)', fontSize: 14, outline: 'none' }}
            />
          </div>
        </div>

        <div style={{ padding: '4px 22px 12px', flex: 1, overflowY: 'auto' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--win-text-secondary)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Pin size={11} />
            {query ? `搜索结果 (${list.length})` : '固定应用'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
            {list.map((app) => (
              <button
                key={app.id}
                onClick={() => handleOpen(app.id)}
                onContextMenu={(e) => handleAppRightClick(e, app.id)}
                className="start-app-tile"
                title={app.name}
              >
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36 }}>{app.icon}</span>
                <span style={{ fontSize: 11, textAlign: 'center', lineHeight: '14px', color: 'var(--win-text)' }}>{app.name}</span>
              </button>
            ))}
            {list.length === 0 && (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 20, color: 'var(--win-text-secondary)', fontSize: 12 }}>
                没有找到匹配的应用
              </div>
            )}
          </div>

          {!query && (
            <>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--win-text-secondary)', margin: '20px 0 10px' }}>
                推荐
              </div>
              <button className="start-recommend-row" onClick={() => { openApp('file-explorer', { initialPath: '/Recycle Bin' }); onClose(); }}>
                <span style={{ fontSize: 22 }}>🗑️</span>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                  <div style={{ fontSize: 13, color: 'var(--win-text)' }}>回收站</div>
                  <div style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>查看已删除文件 / 还原</div>
                </div>
              </button>
            </>
          )}
        </div>

        <div style={{
          padding: '10px 22px',
          borderTop: '1px solid var(--win-surface-stroke)',
          background: 'rgba(0,0,0,0.04)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <button className="start-bottom-btn">
            <span style={{
              width: 28, height: 28, borderRadius: '50%', background: 'var(--win-accent)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 13, fontWeight: 600,
            }}>{userInitial}</span>
            <span style={{ fontSize: 13 }}>{username}</span>
          </button>

          <button onClick={handleLogout} className="start-bottom-btn" title="注销">
            <Power size={16} />
            <span style={{ fontSize: 13 }}>注销</span>
          </button>
        </div>
      </div>

      {ctxMenu && (
        <>
          <div onMouseDown={() => setCtxMenu(null)} style={{ position: 'fixed', inset: 0, zIndex: 10500 }} />
          <div className="context-menu" style={{ position: 'fixed', left: ctxMenu.x, top: ctxMenu.y, zIndex: 10501 }}>
            <div className="context-menu-item" onClick={() => sendToDesktop(ctxMenu.appId)}>
              <span>📌</span><span>发送到桌面（创建快捷方式）</span>
            </div>
            <div className="context-menu-item" onClick={() => { openApp(ctxMenu.appId); setCtxMenu(null); onClose(); }}>
              <span>📂</span><span>打开</span>
            </div>
          </div>
        </>
      )}
    </>
  );
};
