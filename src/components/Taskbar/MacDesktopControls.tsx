import { useSessionControls } from '@/components/SystemSession/sessionControls';
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent, type CSSProperties, type DragEvent, type ReactNode } from 'react';
import { AppWindow, Box, Grid2X2, Search, Wifi, WifiOff, SlidersHorizontal, Volume2, Moon, Sun, Settings2, Monitor } from 'lucide-react';
import { appIcon, appRegistry } from '@/apps/registry';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { StartMenu } from '@/components/StartMenu/StartMenu';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { useAuthStore } from '@/store/auth.store';
import { useWindowStore } from '@/store/window.store';
import { useSystemStore } from '@/store/system.store';
import { dockInfluence } from './dockMotion';
import { DesktopCalendar } from '@/components/Desktop/DesktopCalendar';

const previousDefaults = ['file-explorer', 'browser', 'sticky-notes', 'terminal', 'vscode', 'settings'];
const prototypeDefaults = ['file-explorer', 'browser', 'sticky-notes', 'image-viewer', 'terminal', 'vscode', 'wps-word', 'wps-excel', 'settings'];
const previousExpandedDefaults = [
  'file-explorer', 'terminal', 'browser', 'sticky-notes', 'image-viewer', 'media-player', 'calculator', 'settings',
  'dasb-mindmap', 'wps-word', 'wps-excel', 'vscode', 'dasb-pdf', 'dasb-api', 'ai-chat', 'dasb-qrcode',
];
const previousDockPins = [...previousExpandedDefaults, 'notepad', 'dasb-excalidraw', 'dasb-archive', 'arcade-hall'];
const defaultPins = [...previousDockPins.slice(0, 4), 'dasb-image', ...previousDockPins.slice(4)];
const pinsKey = 'pageos:dock:pins';

function loadPins(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(pinsKey) ?? 'null');
    if (Array.isArray(stored) && ![previousDefaults, prototypeDefaults, previousExpandedDefaults, previousDockPins].some(defaults =>
      defaults.length === stored.length && defaults.every((id, index) => id === stored[index]))) {
      return [...new Set(stored.filter(id => typeof id === 'string' && Object.hasOwn(appRegistry, id)))];
    }
  } catch { /* use the defaults */ }
  return defaultPins;
}

function applyDockMotion(dock: HTMLElement, clientX: number, gap: number) {
  const slots = Array.from(dock.querySelectorAll<HTMLElement>('.mac-dock-slot'));
  const metrics = slots.map(slot => {
    const bounds = slot.getBoundingClientRect();
    const distance = bounds.left + bounds.width / 2 - clientX;
    const scale = dockInfluence(distance, (bounds.width + gap) * 2.5);
    return { slot, scale, direction: Math.sign(distance) };
  });
  for (const { slot, scale, direction } of metrics) {
    slot.style.setProperty('--dock-magnify', String(1 + scale * .63));
    slot.style.setProperty('--dock-lift', `${scale * -10}px`);
    slot.style.setProperty('--dock-shift', `${direction * scale * 13}px`);
  }
}

export function MacDesktopControls() {
  const session = useSessionControls();
  const openApp = useOpenApp();
  const windows = useWindowStore(state => state.windows);
  const activeId = useWindowStore(state => state.activeWindowId);
  const openLogin = useAuthStore(state => state.openLogin);
  const signedIn = useAuthStore(state => state.isAuthenticated);
  const { menu, open, close } = useContextMenu();
  const [pinned, setPinned] = useState(loadPins);
  const draggingPin = useRef<string>(undefined);
  const dockFrame = useRef(0);
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [panel, setPanel] = useState<'control' | 'calendar'>();
  const [viewport, setViewport] = useState(window.innerWidth);
  const [now, setNow] = useState(() => new Date());
  const [online, setOnline] = useState(navigator.onLine);
  const settings = useSystemStore(state => state.settings);
  const setSettings = useSystemStore(state => state.setSettings);
  const activeWindow = windows.find(win => win.id === activeId);
  const running = windows.filter(win => !win.isClosing);
  const minimized = running.filter(win => win.state === 'minimized' || win.isMinimizing);
  const dockApps = [...new Set([...pinned, ...running.map(win => win.appId)])];
  const slots = dockApps.length + minimized.length + 2;
  const dockGap = viewport >= 1100 ? 11 : viewport >= 740 ? 9 : 7;
  const dockPadding = 14;
  const dockChromeWidth = 2 * dockPadding + 2 + 7; // Horizontal padding, border and divider.
  const dockMaxWidth = viewport - 24;
  const slotSize = Math.min(49, Math.max(37, Math.floor((dockMaxWidth - dockChromeWidth) / slots) - dockGap));
  const dockOverflow = slots * (slotSize + dockGap) + dockChromeWidth > dockMaxWidth;

  function moveDockPointer(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === 'touch' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { currentTarget, clientX } = event;
    cancelAnimationFrame(dockFrame.current);
    dockFrame.current = requestAnimationFrame(() => applyDockMotion(currentTarget, clientX, dockGap));
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    const connectionChanged = () => setOnline(navigator.onLine);
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener('online', connectionChanged);
    window.addEventListener('offline', connectionChanged);
    window.addEventListener('resize', resize);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(dockFrame.current);
      window.removeEventListener('online', connectionChanged);
      window.removeEventListener('offline', connectionChanged);
      window.removeEventListener('resize', resize);
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(pinsKey, JSON.stringify(pinned)); } catch { /* session remains usable */ }
  }, [pinned]);

  useEffect(() => {
    const leave = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('.mac-launcher, [data-pageos-launcher], .context-menu')) setLauncherOpen(false);
      if (!target.closest('.mac-control, [data-pageos-panel]')) setPanel(undefined);
    };
    const shortcut = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setLauncherOpen(false); setPanel(undefined); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.defaultPrevented) {
        event.preventDefault();
        setLauncherOpen(value => !value);
        setPanel(undefined);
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
      ...(!appRegistry[id].singleton && appWindows.length ? [{ label: '新建窗口', onClick: () => openApp(id) }] : []),
      { label: isPinned ? '从 Dock 移除' : '固定到 Dock', onClick: () => togglePin(id) },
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

  function togglePin(id: string) {
    setPinned(pins => pins.includes(id) ? pins.filter(pin => pin !== id) : [...pins, id]);
  }

  const toggleLauncher = () => { setPanel(undefined); setLauncherOpen(value => !value); };
  const togglePanel = (next: 'control' | 'calendar') => { setLauncherOpen(false); setPanel(value => value === next ? undefined : next); };
  const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(now).replace('日周', '日 周');
  const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  const flipTheme = () => setSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' });
  const hideWindows = () => running.forEach(win => useWindowStore.getState().minimizeWindow(win.id));

  return (
    <>
      <header className="mac-menubar">
        <button className="mac-brand" aria-label="PageOS 系统菜单" onClick={event => open(event, [
          { label: '系统设置', onClick: () => openApp('settings') },
          { label: '打开应用库', onClick: () => setLauncherOpen(true) },
          { label: signedIn ? '同步设置' : '登录云端同步', onClick: () => signedIn ? openApp('settings', { initialSection: 'network' }) : openLogin() },
          { divider: true },
          { label: '使用指南', onClick: session.showGuide },
          { label: '重新启动', onClick: () => session.power('restart') },
          { label: '关机', onClick: () => session.power('shutdown') },
        ], 'below')}><span className="mac-brand-mark"><Box size={18} strokeWidth={1.8} /></span>PageOS</button>
        <span className="mac-menu-rule" aria-hidden="true" />
        <strong className="mac-active-app">{activeWindow ? appRegistry[activeWindow.appId]?.name : '桌面'}</strong>
        <button className="mac-menu-label" onClick={event => open(event, [
          { label: '本机磁盘', onClick: () => openApp('file-explorer', { initialPath: 'pageos://computer' }) },
          { label: '文档', onClick: () => openApp('file-explorer', { initialPath: '/Documents' }) },
          { label: '代码工作台', onClick: () => openApp('vscode') },
        ], 'below')}>文件</button>
        <button className="mac-menu-label" onClick={event => open(event, [
          { label: '显示桌面', icon: <Monitor size={14} />, onClick: hideWindows },
          { label: settings.theme === 'dark' ? '切换浅色外观' : '切换深色外观', onClick: flipTheme },
          { label: '桌面外观设置', onClick: () => openApp('settings') },
        ], 'below')}>显示</button>
        <button className="mac-menu-label" onClick={event => open(event, activeWindow ? [
          { label: '最小化当前窗口', onClick: () => useWindowStore.getState().minimizeWindow(activeWindow.id) },
          { label: '缩放当前窗口', onClick: () => useWindowStore.getState().maximizeWindow(activeWindow.id) },
          { divider: true },
          ...running.map(win => ({ label: win.title, onClick: () => restore(win.id) })),
        ] : [{ label: '打开应用库', onClick: () => setLauncherOpen(true) }, ...running.map(win => ({ label: win.title, onClick: () => restore(win.id) }))], 'below')}>窗口</button>
        <div className="mac-menu-status">
          <button data-pageos-launcher onClick={toggleLauncher} aria-label="搜索应用" aria-expanded={launcherOpen} aria-controls={launcherOpen ? 'pageos-app-library' : undefined} title="搜索应用（Ctrl/⌘ + K）"><Search size={15} /></button>
          <button data-pageos-panel onClick={() => togglePanel('control')} title={online ? '网络可用' : '离线'} aria-label={online ? '查看网络状态（已连接）' : '查看网络状态（离线）'}>{online ? <Wifi size={16} /> : <WifiOff size={16} />}</button>
          <button data-pageos-panel onClick={() => togglePanel('control')} aria-label="控制中心" aria-expanded={panel === 'control'}><SlidersHorizontal size={16} /></button>
          <button data-pageos-panel className="mac-clock" onClick={() => togglePanel('calendar')} aria-expanded={panel === 'calendar'} title="查看日历"><time dateTime={now.toISOString()}><span>{date}</span><strong>{time}</strong></time></button>
        </div>
      </header>
      {launcherOpen && <StartMenu onClose={() => setLauncherOpen(false)} mac={{ pinned, togglePin }} />}
      {panel === 'calendar' && <div className="mac-control mac-calendar-popover"><DesktopCalendar /></div>}
      {panel === 'control' && <section className="mac-control" aria-label="控制中心">
        <div className="mac-control-row">{online ? <Wifi size={17} /> : <WifiOff size={17} />}<span>网络</span><small>{online ? '已连接' : '离线'}</small></div>
        <button className="mac-control-row" onClick={flipTheme}>{settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}<span>外观</span><small>{settings.theme === 'dark' ? '深色' : '浅色'}</small></button>
        <label className="mac-control-row"><Volume2 size={17} /><input type="range" min={0} max={100} value={settings.volume} aria-label="音量" onChange={event => {
          const volume = Number(event.target.value);
          setSettings({ volume });
          document.querySelectorAll<HTMLMediaElement>('audio,video').forEach(media => { media.volume = volume / 100; });
        }} /><small>{settings.volume}%</small></label>
        <button className="mac-control-row" onClick={() => { setPanel(undefined); openApp('settings'); }}><Settings2 size={17} /><span>系统设置</span></button>
      </section>}
      <nav className="mac-dock" aria-label="Dock" data-overflow={dockOverflow} style={{ '--dock-slot': `${slotSize}px`, '--dock-gap': `${dockGap}px`, '--dock-padding': `${dockPadding}px` } as CSSProperties}
        onPointerMove={moveDockPointer}
        onPointerLeave={event => {
          cancelAnimationFrame(dockFrame.current);
          event.currentTarget.querySelectorAll('.mac-dock-slot').forEach(slot => slot.removeAttribute('style'));
        }}>
        <DockItem label="应用库" launcher expanded={launcherOpen} onClick={toggleLauncher}><Grid2X2 size={24} /></DockItem>
        {dockApps.map(id => (
          <DockItem key={id} label={appRegistry[id].name} appId={id} active={activeWindow?.appId === id}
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
        {minimized.map(win => (
          <DockItem key={win.id} windowId={win.id} label={`还原 ${win.title}`}
            minimized entering={win.isMinimizing} onClick={() => restore(win.id)}>{appRegistry[win.appId]?.icon}</DockItem>
        ))}
        <DockItem label="废纸篓"
          onClick={() => openApp('file-explorer', { initialPath: '/Recycle Bin' })}>{appIcon('recycle-bin')}</DockItem>
      </nav>
      {menu && <ContextMenu {...menu} onClose={close} />}
    </>
  );
}

function DockItem({ label, children, running, active, minimized, entering, launcher, expanded, appId, windowId, onClick, onContextMenu, drag }: {
  label: string; children: ReactNode; running?: boolean; active?: boolean; minimized?: boolean; entering?: boolean;
  launcher?: boolean; expanded?: boolean; appId?: string; windowId?: string; onClick: () => void; onContextMenu?: (event: ReactMouseEvent) => void;
  drag?: { onDragStart: (event: DragEvent) => void; onDragOver: (event: DragEvent) => void; onDragEnd: () => void; onDrop: (event: DragEvent) => void };
}) {
  return (
    <div className="mac-dock-slot" data-dock-entering={entering || undefined} data-dock-window={windowId} data-dock-app={appId} draggable={Boolean(drag)} {...drag}>
      <button type="button" className={`mac-dock-button${minimized ? ' mac-dock-minimized' : ''}${launcher ? ' mac-dock-launcher' : ''}`}
        data-pageos-launcher={launcher || undefined} disabled={entering} aria-label={label} aria-expanded={expanded} aria-controls={expanded ? 'pageos-app-library' : undefined} onClick={event => {
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            event.currentTarget.animate([{ translate: '0 0' }, { translate: '0 -10px', offset: .38 }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' });
          }
          onClick();
        }} onContextMenu={onContextMenu}>
        <span className="mac-dock-art" aria-hidden="true">{children}</span>
      </button>
      <span className="mac-dock-tooltip" aria-hidden="true">{label}</span>
      {running && <span className={`mac-dock-open${active ? ' active' : ''}`} aria-label={active ? '当前应用' : '运行中'} />}
    </div>
  );
}
