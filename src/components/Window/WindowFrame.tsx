import React, { useRef, useState, useCallback } from 'react';
import { useWindowStore } from '@/store/window.store';
import type { WindowInstance, WindowState } from '@/types/window.types';
import { TitleBar } from './TitleBar';

interface Props {
  window: WindowInstance;
  children: React.ReactNode;
}

const SNAP_THRESHOLD = 8;

function getSnapRect(snap: WindowState) {
  const w = window.innerWidth;
  const h = window.innerHeight - 48;
  switch (snap) {
    case 'snap-left':       return { x: 0, y: 0, width: w / 2, height: h };
    case 'snap-right':      return { x: w / 2, y: 0, width: w / 2, height: h };
    case 'snap-topleft':    return { x: 0, y: 0, width: w / 2, height: h / 2 };
    case 'snap-topright':   return { x: w / 2, y: 0, width: w / 2, height: h / 2 };
    case 'snap-bottomleft': return { x: 0, y: h / 2, width: w / 2, height: h / 2 };
    case 'snap-bottomright':return { x: w / 2, y: h / 2, width: w / 2, height: h / 2 };
    default:                return null;
  }
}

function getSnapZone(ex: number, ey: number): WindowState | null {
  const w = window.innerWidth;
  const h = window.innerHeight - 48;
  if (ex <= SNAP_THRESHOLD) {
    if (ey <= SNAP_THRESHOLD) return 'snap-topleft';
    if (ey >= h - SNAP_THRESHOLD) return 'snap-bottomleft';
    return 'snap-left';
  }
  if (ex >= w - SNAP_THRESHOLD) {
    if (ey <= SNAP_THRESHOLD) return 'snap-topright';
    if (ey >= h - SNAP_THRESHOLD) return 'snap-bottomright';
    return 'snap-right';
  }
  if (ey <= SNAP_THRESHOLD) return 'maximized';
  return null;
}

export const WindowFrame: React.FC<Props> = ({ window: win, children }) => {
  const { setWindowRect, focusWindow, snapWindow, maximizeWindow, closeWindow, minimizeWindow } = useWindowStore();
  const [snapZone, setSnapZone] = useState<WindowState | null>(null);
  const isDragging = useRef(false);
  const dragStart = useRef({ mx: 0, my: 0, wx: 0, wy: 0 });
  const isResizing = useRef<string | null>(null);
  const resizeStart = useRef({ mx: 0, my: 0, x: 0, y: 0, w: 0, h: 0 });

  const isMaximized = win.state === 'maximized';
  const isSnapped = win.state.startsWith('snap-');
  const effectiveRect = (() => {
    if (isMaximized) return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight - 48 };
    const r = getSnapRect(win.state as WindowState);
    return r ?? win.rect;
  })();

  const handleTitlebarMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if (isMaximized || isSnapped) {
      // unsnap: restore and reposition under cursor
      const prevRect = win.prevRect;
      const ratio = e.clientX / window.innerWidth;
      const newX = Math.max(0, e.clientX - prevRect.width * ratio);
      setWindowRect(win.id, { x: newX, y: 0, width: prevRect.width, height: prevRect.height });
      useWindowStore.getState().windows
        .find(w => w.id === win.id);
      // set state to normal first
      useWindowStore.setState(s => ({
        windows: s.windows.map(w => w.id === win.id ? { ...w, state: 'normal', rect: { x: newX, y: 0, width: prevRect.width, height: prevRect.height } } : w)
      }));
      dragStart.current = { mx: e.clientX, my: e.clientY, wx: newX, wy: 0 };
    } else {
      dragStart.current = { mx: e.clientX, my: e.clientY, wx: win.rect.x, wy: win.rect.y };
    }

    focusWindow(win.id);
    isDragging.current = true;
    e.preventDefault();

    const onMove = (ev: MouseEvent) => {
      if (!isDragging.current) return;
      const dx = ev.clientX - dragStart.current.mx;
      const dy = ev.clientY - dragStart.current.my;
      const newX = dragStart.current.wx + dx;
      const newY = Math.max(0, dragStart.current.wy + dy);
      setWindowRect(win.id, { x: newX, y: newY });

      const zone = getSnapZone(ev.clientX, ev.clientY);
      setSnapZone(zone);
    };

    const onUp = (ev: MouseEvent) => {
      isDragging.current = false;
      setSnapZone(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);

      const zone = getSnapZone(ev.clientX, ev.clientY);
      if (zone === 'maximized') {
        maximizeWindow(win.id);
      } else if (zone) {
        snapWindow(win.id, zone);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [win, focusWindow, setWindowRect, maximizeWindow, snapWindow, isMaximized, isSnapped]);

  const handleResizeMouseDown = useCallback((e: React.MouseEvent, direction: string) => {
    if (isMaximized || isSnapped) return;
    e.preventDefault();
    e.stopPropagation();
    focusWindow(win.id);
    isResizing.current = direction;
    resizeStart.current = {
      mx: e.clientX, my: e.clientY,
      x: win.rect.x, y: win.rect.y,
      w: win.rect.width, h: win.rect.height,
    };

    const minW = 280, minH = 200;
    const onMove = (ev: MouseEvent) => {
      const { mx, my, x, y, w, h } = resizeStart.current;
      const dx = ev.clientX - mx;
      const dy = ev.clientY - my;
      const dir = isResizing.current!;
      let nx = x, ny = y, nw = w, nh = h;

      if (dir.includes('e')) nw = Math.max(minW, w + dx);
      if (dir.includes('s')) nh = Math.max(minH, h + dy);
      if (dir.includes('w')) { nw = Math.max(minW, w - dx); nx = x + w - nw; }
      if (dir.includes('n')) { nh = Math.max(minH, h - dy); ny = y + h - nh; }

      setWindowRect(win.id, { x: nx, y: ny, width: nw, height: nh });
    };

    const onUp = () => {
      isResizing.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [win, focusWindow, setWindowRect, isMaximized, isSnapped]);

  const snapOverlayRect = snapZone ? getSnapRect(snapZone) : null;

  return (
    <>
      {/* Snap preview overlay */}
      {snapOverlayRect && (
        <div
          className="snap-overlay"
          style={{
            left: snapOverlayRect.x + 4,
            top: snapOverlayRect.y + 4,
            width: snapOverlayRect.width - 8,
            height: snapOverlayRect.height - 8,
          }}
        />
      )}

      <div
        style={{
          position: 'absolute',
          left: effectiveRect.x,
          top: effectiveRect.y,
          width: effectiveRect.width,
          height: effectiveRect.height,
          zIndex: win.zIndex,
          pointerEvents: win.isClosing || win.isMinimizing ? 'none' : 'auto',
          display: win.state === 'minimized' && !win.isMinimizing ? 'none' : 'flex',
          flexDirection: 'column',
          borderRadius: isMaximized ? 0 : 8,
          overflow: 'hidden',
          boxShadow: '0 8px 40px rgba(0,0,0,0.25), 0 2px 8px rgba(0,0,0,0.15)',
          border: isMaximized ? 'none' : '1px solid rgba(255,255,255,0.12)',
          animation: win.isClosing ? 'win-close 0.15s ease-in both'
            : win.isMinimizing ? 'win-minimize 0.2s ease-in both'
            : 'win-open 0.2s cubic-bezier(0.25,0.8,0.25,1) both',
        }}
        onClick={() => focusWindow(win.id)}
      >
        <TitleBar
          window={win}
          onMouseDown={handleTitlebarMouseDown}
          onClose={() => closeWindow(win.id)}
          onMinimize={() => minimizeWindow(win.id)}
          onMaximize={() => maximizeWindow(win.id)}
          isMaximized={isMaximized}
        />

        {/* Content area */}
        <div
          style={{
            flex: 1,
            overflow: 'hidden',
            background: 'var(--win-surface)',
            backdropFilter: 'var(--win-blur)',
            WebkitBackdropFilter: 'var(--win-blur)',
            position: 'relative',
          }}
        >
          {children}
        </div>

        {/* Resize handles */}
        {!isMaximized && !isSnapped && (
          <>
            {(['n','s','e','w','ne','nw','se','sw'] as const).map((dir) => (
              <div
                key={dir}
                onMouseDown={(e) => handleResizeMouseDown(e, dir)}
                style={{
                  position: 'absolute',
                  cursor: `${dir === 'n' || dir === 's' ? 'ns' : dir === 'e' || dir === 'w' ? 'ew' : dir === 'ne' || dir === 'sw' ? 'nesw' : 'nwse'}-resize`,
                  zIndex: 10,
                  ...getResizeHandleStyle(dir),
                }}
              />
            ))}
          </>
        )}
      </div>
    </>
  );
};

function getResizeHandleStyle(dir: string): React.CSSProperties {
  const s = 6;
  switch (dir) {
    case 'n':  return { top: 0, left: s, right: s, height: s };
    case 's':  return { bottom: 0, left: s, right: s, height: s };
    case 'e':  return { right: 0, top: s, bottom: s, width: s };
    case 'w':  return { left: 0, top: s, bottom: s, width: s };
    case 'ne': return { top: 0, right: 0, width: s, height: s };
    case 'nw': return { top: 0, left: 0, width: s, height: s };
    case 'se': return { bottom: 0, right: 0, width: s, height: s };
    case 'sw': return { bottom: 0, left: 0, width: s, height: s };
    default:   return {};
  }
}
