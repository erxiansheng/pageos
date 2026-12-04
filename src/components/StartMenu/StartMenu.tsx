import { useSessionControls } from '@/components/SystemSession/sessionControls';
import React, { useState } from 'react';
import { useOpenApp } from '@/hooks/useOpenApp';
import { authApi } from '@/api/auth.api';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { fsApi } from '@/api/fs.api';
import { appCategories, appIcon, appRegistry } from '@/apps/registry';
import { modal } from '@/components/Modal/Modal';
import { fsBus } from '@/lib/fsBus';
import { Search, LogIn, LogOut, X, Grid2X2, Laptop, Image, FileText, Music2, Film, Code2, Shapes, Pin, Monitor, SquareArrowOutUpRight, Power } from 'lucide-react';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { useContextMenu } from '@/hooks/useContextMenu';

interface Props {
  onClose: () => void;
  mac?: { pinned: string[]; togglePin: (id: string) => void };
}

const sectionIcons = { all: Grid2X2, system: Laptop, image: Image, document: FileText, audio: Music2, video: Film, development: Code2, other: Shapes };

export const StartMenu: React.FC<Props> = ({ onClose, mac }) => {
  const session = useSessionControls();
  const powerMenu = useContextMenu();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; appId: string } | null>(null);
  const macMenu = useContextMenu();
  const openApp = useOpenApp();
  const { isAuthenticated, openLogin, logout } = useAuthStore();
  const settings = useSystemStore((s) => s.settings);
  const addNotification = useSystemStore((s) => s.addNotification);

  const keyword = query.trim().toLowerCase();
  const apps = Object.values(appRegistry);
  const groups = keyword ? [{
    id: 'results', name: '搜索结果',
    apps: apps.filter(app => [app.name, app.id, app.searchTerms].some(value => value?.toLowerCase().includes(keyword))),
  }] : appCategories.map(category => ({
    ...category, apps: apps.filter(app => (app.category ?? 'system') === category.id),
  }));

  const handleOpen = (id: string) => { openApp(id); onClose(); };

  const handleAccount = async () => {
    if (!isAuthenticated) { onClose(); openLogin(); return; }
    if (!(await modal.confirm('退出云端同步并继续使用本机数据？', { title: '退出同步', okText: '退出同步' }))) return;
    logout();
    onClose();
    void authApi.logout().catch(() => {});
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
    if (mac) {
      macMenu.open(e, [
        { label: '打开应用', icon: <SquareArrowOutUpRight size={14} />, onClick: () => handleOpen(appId) },
        { label: mac.pinned.includes(appId) ? '从 Dock 移除' : '固定到 Dock', icon: <Pin size={14} />, onClick: () => mac.togglePin(appId) },
        { label: '创建桌面快捷方式', icon: <Monitor size={14} />, onClick: () => void sendToDesktop(appId) },
      ]);
      return;
    }
    e.preventDefault(); e.stopPropagation();
    setCtxMenu({ x: e.clientX, y: e.clientY, appId });
  };

  const username = settings.username || 'User';
  const userInitial = username.charAt(0).toUpperCase();

  if (mac) {
    const visibleGroups = groups.filter(group => keyword || category === 'all' || group.id === category);
    return (
      <>
        <section className="mac-launcher" id="pageos-app-library" role="dialog" aria-label="应用库">
          <div className="mac-launcher-top">
            <strong>应用库</strong>
            <label className="mac-launcher-search">
              <Search size={16} />
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索应用…" aria-label="搜索应用" autoFocus
                onKeyDown={event => {
                  const first = visibleGroups[0]?.apps[0];
                  if (keyword && first && event.key === 'Enter' && !event.nativeEvent.isComposing) handleOpen(first.id);
                }} />
            </label>
            <button className="mac-launcher-close" onClick={onClose} aria-label="关闭应用库"><X size={17} /></button>
          </div>
          <nav className="mac-launcher-nav" aria-label="应用分类">
            {[{ id: 'all', name: '全部应用' }, ...appCategories].map(section => {
              const Icon = sectionIcons[section.id as keyof typeof sectionIcons] ?? Shapes;
              return <button key={section.id} aria-pressed={!keyword && section.id === category} onClick={() => { setQuery(''); setCategory(section.id); }}><Icon size={15} />{section.name}</button>;
            })}
          </nav>
          <div className="mac-launcher-content">
            {visibleGroups.map(group => (
              <section key={group.id}>
                <h2>{group.name}</h2>
                {group.apps.length ? <div className="mac-launcher-grid">
                  {group.apps.map(app => <button key={app.id} title={app.name} onClick={() => handleOpen(app.id)} onContextMenu={event => handleAppRightClick(event, app.id)}>
                    {app.icon}<span>{app.name}</span>
                  </button>)}
                </div> : <p role="status">没有找到匹配的应用</p>}
              </section>
            ))}
          </div>
          <footer className="mac-launcher-foot">
            <span>{username} · {isAuthenticated ? '同步已开启' : '本机模式'}</span>
            <button onClick={handleAccount}>{isAuthenticated ? <LogOut size={14} /> : <LogIn size={14} />}{isAuthenticated ? '退出同步' : '登录云端同步'}</button>
          </footer>
        </section>
        {macMenu.menu && <ContextMenu {...macMenu.menu} onClose={macMenu.close} />}
      </>
    );
  }

  return (
    <>
      <div
        className="start-menu startmenu-in"
        style={{
          position: 'fixed', bottom: 54, left: '50%',
          transform: 'translateX(-50%)',
          width: 'min(640px, calc(100vw - 12px))', maxHeight: 'min(650px, calc(100dvh - 64px))',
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
              placeholder="搜索应用…" autoFocus
              style={{ flex: 1, border: 'none', background: 'transparent', color: 'var(--win-text)', fontSize: 14, outline: 'none' }}
            />
          </div>
        </div>

        <div style={{ padding: '4px 22px 12px', flex: 1, overflowY: 'auto' }}>
          {groups.map(group => (
            <section key={group.id} style={{ marginBottom: 12 }}>
              <h2 style={{ fontSize: 13, fontWeight: 600, color: 'var(--win-text-secondary)', marginBottom: 8 }}>{group.name}</h2>
              <div className="start-app-grid">
                {group.apps.map(app => (
                  <button key={app.id} onClick={() => handleOpen(app.id)} onContextMenu={event => handleAppRightClick(event, app.id)}
                    className="start-app-tile" title={app.name}>
                    <span className="start-app-logo">{app.icon}</span>
                    <span className="start-app-label">{app.name}</span>
                  </button>
                ))}
                {!group.apps.length && <div style={{ gridColumn: '1 / -1', padding: 20, textAlign: 'center' }}>没有找到匹配的应用</div>}
              </div>
            </section>
          ))}

          {!query && (
            <>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--win-text-secondary)', margin: '20px 0 10px' }}>
                推荐
              </div>
              <button className="start-recommend-row" onClick={() => { openApp('file-explorer', { initialPath: '/Recycle Bin' }); onClose(); }}>
                <span style={{ display: 'block', width: 24, height: 24, flexShrink: 0 }}>{appIcon('recycle-bin')}</span>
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
          <div className="start-bottom-btn">
            <span style={{
              width: 28, height: 28, borderRadius: '50%', background: 'var(--win-accent)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontSize: 13, fontWeight: 600,
            }}>{userInitial}</span>
            <span style={{ fontSize: 13 }}>{username} · {isAuthenticated ? '同步已开启' : '本机模式'}</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <button onClick={handleAccount} className="start-bottom-btn">
              {isAuthenticated ? <LogOut size={16} /> : <LogIn size={16} />}
              <span>{isAuthenticated ? '退出同步' : '登录云端同步'}</span>
            </button>
            <button type="button" className="start-bottom-btn" aria-label="电源与指南" aria-expanded={!!powerMenu.menu}
              onClick={event => powerMenu.open(event, [
                { label: '使用指南', onClick: () => { onClose(); session.showGuide(); } },
                { divider: true },
                { label: '重新启动', onClick: () => { onClose(); session.power('restart'); } },
                { label: '关机', onClick: () => { onClose(); session.power('shutdown'); } },
              ], 'below')}><Power size={16} /></button>
          </div>
        </div>
      </div>

      {powerMenu.menu && <ContextMenu {...powerMenu.menu} onClose={powerMenu.close} />}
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
