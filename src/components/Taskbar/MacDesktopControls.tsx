import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type DragEvent, type ReactNode } from 'react';
import { AppWindow, Command, Grid2X2, Search, Wifi, WifiOff } from 'lucide-react';
import { appIcon, appRegistry } from '@/apps/registry';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { StartMenu } from '@/components/StartMenu/StartMenu';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { useAuthStore } from '@/store/auth.store';
import { useWindowStore } from '@/store/window.store';

const defaultPins = ['file-explorer', 'browser', 'sticky-notes', 'terminal', 'vscode', 'settings'];
const pinsKey = 'pageos:dock:pins';
const dockWidth = 46;

function loadPins(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(pinsKey) ?? 'null');
    if (Array.isArray(stored)) return [...new Set(stored.filter(id => typeof id === 'string' && Object.hasOwn(appRegistry, id)))];
  } catch { /* use the defaults */ }
  return defaultPins;
}

export function MacDesktopControls() {
  const openApp = useOpenApp();
  const windows = useWindowStore(state => state.windows);
  const activeId = useWindowStore(state => state.activeWindowId);
  const openLogin = useAuthStore(state => state.openLogin);
  const signedIn = useAuthStore(state => state.isAuthenticated);
  const { menu, open, close } = useContextMenu();
  const [pinned, setPinned] = useState(loadPins);
  const draggingPin = useRef<string>(undefined);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [hover, setHover] = useState<number>();
  const [now, setNow] = useState(() => new Date());
  const [online, setOnline] = useState(navigator.onLine);
  const activeWindow = windows.find(win => win.id === activeId);
  const running = windows.filter(win => !win.isClosing);
  const minimized = running.filter(win => win.state === 'minimized');
  const dockApps = [...new Set([...pinned, ...running.map(win => win.appId)])];

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    const connectionChanged = () => setOnline(navigator.onLine);
    window.addEventListener('online', connectionChanged);
    window.addEventListener('offline', connectionChanged);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', connectionChanged);
      window.removeEventListener('offline', connectionChanged);
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(pinsKey, JSON.stringify(pinned)); } catch { /* session remains usable */ }
  }, [pinned]);

  useEffect(() => {
    const leave = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && !target.closest('.start-menu, [data-pageos-launcher], .context-menu')) setLauncherOpen(false);
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLauncherOpen(false);
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setLauncherOpen(value => !value);
      }
    };
    window.addEventListener('mousedown', leave);
    window.addEventListener('keydown', shortcut);
    return () => {
      window.removeEventListener('mousedown', leave);
      window.removeEventListener('keydown', shortcut);
    };
  }, []);

  const restore = (id: string) => {
    const state = useWindowStore.getState();
    const win = state.windows.find(item => item.id === id);
    if (!win) return;
    if (win.state === 'minimized' || win.isMinimizing) state.restoreWindow(id);
    else state.focusWindow(id);
  };

  function activateApp(id: string) {
    const matches = running.filter(win => win.appId === id).sort((a, b) => b.zIndex - a.zIndex);
    const target = matches.find(win => win.state !== 'minimized' && !win.isMinimizing) ?? matches[0];
    if (target) restore(target.id);
    else openApp(id);
  }

  function appMenu(event: ReactMouseEvent, id: string) {
    const appWindows = running.filter(win => win.appId === id);
    const isPinned = pinned.includes(id);
    open(event, [
      { label: '打开应用', onClick: () => activateApp(id) },
      { label: isPinned ? '从 Dock 移除' : '固定到 Dock', onClick: () => setPinned(pins => isPinned ? pins.filter(pin => pin !== id) : [...pins, id]) },
      ...appWindows.map(win => ({ label: win.title, onClick: () => restore(win.id), icon: <AppWindow size={13} /> })),
      ...(appWindows.length ? [{ label: '关闭应用窗口', danger: true, onClick: () => {
        appWindows.forEach(win => useWindowStore.getState().closeWindow(win.id));
      } }] : []),
    ]);
  }

  function dropPin(event: DragEvent, target: string) {
    const source = draggingPin.current;
    if (!source || source === target) return;
    event.preventDefault();
    setPinned(pins => {
      const order = pins.filter(pin => pin !== source);
      order.splice(pins.indexOf(target), 0, source);
      return order;
    });
    draggingPin.current = undefined;
  }

  const toggleLauncher = () => setLauncherOpen(value => !value);
  const date = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short' }).format(now);
  const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(now);

  return (
    <>
      <header className="mac-menubar">
        <button className="mac-brand" aria-label="PageOS 系统菜单" onClick={event => open(event, [
          { label: '系统设置', onClick: () => openApp('settings') },
          { label: '打开应用库', onClick: () => setLauncherOpen(true) },
          { label: signedIn ? '同步设置' : '登录云端同步', onClick: () => signedIn ? openApp('settings', { initialSection: 'network' }) : openLogin() },
        ])}><span className="mac-brand-mark"><Command size={13} /></span>PageOS</button>
        <strong className="mac-active-app">{activeWindow ? appRegistry[activeWindow.appId]?.name : '桌面'}</strong>
        <button className="mac-menu-label" onClick={event => open(event, [
          { label: '本机磁盘', onClick: () => openApp('file-explorer', { initialPath: 'pageos://computer' }) },
          { label: '文档', onClick: () => openApp('file-explorer', { initialPath: '/Documents' }) },
          { label: '代码工作台', onClick: () => openApp('vscode') },
        ])}>文件</button>
        <button className="mac-menu-label" onClick={event => open(event, activeWindow ? [
          { label: '最小化当前窗口', onClick: () => useWindowStore.getState().minimizeWindow(activeWindow.id) },
          { label: '缩放当前窗口', onClick: () => useWindowStore.getState().maximizeWindow(activeWindow.id) },
          { divider: true },
          ...running.map(win => ({ label: win.title, onClick: () => restore(win.id) })),
        ] : [{ label: '打开应用库', onClick: () => setLauncherOpen(true) }, ...running.map(win => ({ label: win.title, onClick: () => restore(win.id) }))])}>窗口</button>
        <div className="mac-menu-status">
          <button data-pageos-launcher onClick={toggleLauncher} aria-label="搜索应用" title="搜索应用（Ctrl/⌘ + K）"><Search size={15} /></button>
          <span title={online ? '网络可用' : '离线'} aria-label={online ? '网络可用' : '离线'}>{online ? <Wifi size={16} /> : <WifiOff size={16} />}</span>
          <time dateTime={now.toISOString()}><span>{date}</span> {time}</time>
        </div>
      </header>
      {launcherOpen && <StartMenu onClose={() => setLauncherOpen(false)} />}
      <nav className="mac-dock" aria-label="Dock" onPointerMove={event => {
        if (event.pointerType !== 'mouse') return;
        const item = (event.target as Element).closest<HTMLElement>('[data-dock-slot]');
        const scroll = event.currentTarget.scrollLeft;
        const bounds = event.currentTarget.getBoundingClientRect();
        setHover(item ? Number(item.dataset.dockSlot) + (event.clientX - bounds.left + scroll - item.offsetLeft - item.offsetWidth / 2) / dockWidth : undefined);
      }} onPointerLeave={() => setHover(undefined)}>
        <DockItem index={0} hover={hover} label="应用库" launcher onClick={toggleLauncher}><Grid2X2 size={23} /></DockItem>
        {dockApps.map((id, index) => (
          <DockItem index={index + 1} key={id} hover={hover} label={appRegistry[id].name} appId={id}
            running={running.some(win => win.appId === id)} onClick={() => activateApp(id)} onContextMenu={event => appMenu(event, id)}
            drag={pinned.includes(id) ? {
              onDragStart(event) { draggingPin.current = id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); },
              onDragOver(event) { if (draggingPin.current) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; } },
              onDragEnd() { draggingPin.current = undefined; },
              onDrop(event) { dropPin(event, id); },
            } : undefined}>
            {appRegistry[id].icon}
          </DockItem>
        ))}
        <span className="mac-dock-divider" aria-hidden="true" />
        {minimized.map((win, index) => (
          <DockItem key={win.id} index={dockApps.length + 1 + index} hover={hover} label={`还原 ${win.title}`}
            minimized onClick={() => restore(win.id)}>{appRegistry[win.appId]?.icon}</DockItem>
        ))}
        <DockItem index={dockApps.length + minimized.length + 1} hover={hover} label="废纸篓"
          onClick={() => openApp('file-explorer', { initialPath: '/Recycle Bin' })}>{appIcon('recycle-bin')}</DockItem>
      </nav>
      {menu && <ContextMenu {...menu} onClose={close} />}
    </>
  );
}

function DockItem({ index, hover, label, children, running, minimized, launcher, appId, onClick, onContextMenu, drag }: {
  index: number; hover?: number; label: string; children: ReactNode; running?: boolean; minimized?: boolean;
  launcher?: boolean; appId?: string; onClick: () => void; onContextMenu?: (event: ReactMouseEvent) => void;
  drag?: { onDragStart: (event: DragEvent) => void; onDragOver: (event: DragEvent) => void; onDragEnd: () => void; onDrop: (event: DragEvent) => void };
}) {
  const delta = index - (hover ?? index);
  const spread = hover === undefined ? 0 : Math.max(0, 1 - Math.abs(delta) / 2.2) ** 1.45;
  const style = { '--dock-magnify': 1 + spread * 0.48, '--dock-lift': `${spread * -8}px`, '--dock-shift': `${Math.sign(delta) * spread * 8}px` } as CSSProperties;
  return (
    <div className="mac-dock-slot" data-dock-slot={index} data-dock-app={appId} style={style} draggable={Boolean(drag)} {...drag}>
      <button type="button" className={`mac-dock-button${minimized ? ' mac-dock-minimized' : ''}${launcher ? ' mac-dock-launcher' : ''}`}
        data-pageos-launcher={launcher || undefined} aria-label={label} onClick={onClick} onContextMenu={onContextMenu}>
        {children}
      </button>
      <span className="mac-dock-tooltip" aria-hidden="true">{label}</span>
      {running && <span className="mac-dock-open" aria-label="运行中" />}
    </div>
  );
}
