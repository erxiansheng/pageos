import React, { useRef, useState, useCallback, useLayoutEffect, useEffect } from 'react';
import { useWindowStore } from '@/store/window.store';
import { useSystemStore, windowTransparency } from '@/store/system.store';
import type { WindowInstance, WindowRect, WindowState } from '@/types/window.types';
import { TitleBar } from './TitleBar';

interface Props {
  window: WindowInstance;
  children: React.ReactNode;
  bounds: { width: number; height: number; top: number };
}

const SNAP_THRESHOLD = 8;

function getSnapRect(snap: WindowState, { width: w, height: h }: Props['bounds']) {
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

function getSnapZone(ex: number, clientY: number, { width: w, height: h, top }: Props['bounds']): WindowState | null {
  const ey = clientY - top;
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

function trackPointer(
  event: React.PointerEvent<HTMLDivElement>,
  move: (event: PointerEvent) => void,
  finish: (event?: PointerEvent) => void,
) {
  const target = event.currentTarget;
  const id = event.pointerId;
  target.setPointerCapture(id);

  const onMove = (event: PointerEvent) => {
    if (event.pointerId === id) move(event);
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId === id) stop(event);
  };
  const onCancel = (event: PointerEvent) => {
    if (event.pointerId === id) stop();
  };
  const onBlur = () => stop();
  const stop = (event?: PointerEvent) => {
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('pointerup', onUp);
    target.removeEventListener('pointercancel', onCancel);
    target.removeEventListener('lostpointercapture', onCancel);
    window.removeEventListener('blur', onBlur);
    if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
    finish(event);
  };

  target.addEventListener('pointermove', onMove);
  target.addEventListener('pointerup', onUp);
  target.addEventListener('pointercancel', onCancel);
  target.addEventListener('lostpointercapture', onCancel);
  window.addEventListener('blur', onBlur);
  return stop;
}

export const WindowFrame: React.FC<Props> = ({ window: win, children, bounds }) => {
  const { setWindowRect, focusWindow, snapWindow, maximizeWindow, closeWindow, minimizeWindow } = useWindowStore.getInitialState();
  const active = useWindowStore(state => state.activeWindowId === win.id);
  const mac = useSystemStore(state => state.settings.desktopStyle !== 'windows');
  const transparency = useSystemStore(state => windowTransparency(state.settings.windowTransparency));
  const frame = useRef<HTMLDivElement>(null);
  const [snapZone, setSnapZone] = useState<WindowState | null>(null);
  const gestureCleanup = useRef<() => void>(undefined);
  useEffect(() => () => gestureCleanup.current?.(), []);
  const dragStart = useRef({ mx: 0, my: 0, wx: 0, wy: 0 });

  const isMaximized = win.state === 'maximized';
  const isSnapped = win.state.startsWith('snap-');
  const effectiveRect = (() => {
    if (isMaximized) return { x: 0, y: 0, width: bounds.width, height: bounds.height };
    const r = getSnapRect(win.state, bounds);
    return r ?? {
      x: Math.max(0, Math.min(win.rect.x, bounds.width - Math.min(win.rect.width, 180))),
      y: Math.max(0, Math.min(win.rect.y, bounds.height - 45)),
      width: Math.min(win.rect.width, bounds.width),
      height: Math.min(win.rect.height, bounds.height),
    };
  })();

  useLayoutEffect(() => {
    if (!mac || (!win.isMinimizing && !win.isRestoring) || !frame.current) return;
    if (win.isRestoring && frame.current.style.getPropertyValue('--dock-x')) return;
    const slot = document.querySelector<HTMLElement>(`[data-dock-window="${win.id}"]`) ??
      document.querySelector<HTMLElement>(`[data-dock-app="${win.appId}"]`);
    const target = slot?.getBoundingClientRect();
    frame.current.style.setProperty('--dock-x', `${(target ? target.left + target.width / 2 : bounds.width / 2) - effectiveRect.x - effectiveRect.width / 2}px`);
    frame.current.style.setProperty('--dock-y', `${(target ? target.top + target.height / 2 : bounds.top + bounds.height + 38) - bounds.top - effectiveRect.y - effectiveRect.height / 2}px`);
  }, [mac, win.isMinimizing, win.isRestoring, win.appId, win.id, bounds, effectiveRect.x, effectiveRect.y, effectiveRect.width, effectiveRect.height]);

  const handleTitlebarPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    let unsnap: WindowRect | undefined;
    if (isMaximized || isSnapped) {
      // unsnap: restore and reposition under cursor
      const prevRect = win.prevRect;
      const ratio = e.clientX / window.innerWidth;
      const newX = Math.max(0, e.clientX - prevRect.width * ratio);
      unsnap = { x: newX, y: 0, width: prevRect.width, height: prevRect.height };
      dragStart.current = { mx: e.clientX, my: e.clientY, wx: newX, wy: 0 };
    } else {
      dragStart.current = { mx: e.clientX, my: e.clientY, wx: effectiveRect.x, wy: effectiveRect.y };
    }

    focusWindow(win.id);
    e.preventDefault();
    gestureCleanup.current?.();
    const element = frame.current;
    if (!element) return;
    element.dataset.windowGesture = 'move';
    let pending = 0;
    let moved = false;
    const targetWidth = isMaximized || isSnapped ? win.prevRect.width : effectiveRect.width;
    const position = (event: PointerEvent) => ({
      x: Math.max(0, Math.min(bounds.width - Math.min(180, targetWidth), dragStart.current.wx + event.clientX - dragStart.current.mx)),
      y: Math.max(0, Math.min(bounds.height - 45, dragStart.current.wy + event.clientY - dragStart.current.my)),
    });
    const onMove = (event: PointerEvent) => {
      if (unsnap) {
        const rect = unsnap;
        useWindowStore.setState(state => ({
          windows: state.windows.map(window => window.id === win.id ? { ...window, state: 'normal', rect, isRestoring: false } : window),
        }));
        unsnap = undefined;
      }
      moved = true;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => {
        const { x, y } = position(event);
        element.style.translate = `${x - dragStart.current.wx}px ${y - dragStart.current.wy}px`;
        setSnapZone(getSnapZone(event.clientX, event.clientY, bounds));
      });
    };
    gestureCleanup.current = trackPointer(e, onMove, event => {
      cancelAnimationFrame(pending);
      delete element.dataset.windowGesture;
      element.style.translate = '';
      gestureCleanup.current = undefined;
      setSnapZone(null);
      if (!event || !moved) return;
      setWindowRect(win.id, position(event));
      const zone = getSnapZone(event.clientX, event.clientY, bounds);
      if (zone === 'maximized') maximizeWindow(win.id);
      else if (zone) snapWindow(win.id, zone);
    });
  }, [win, focusWindow, setWindowRect, maximizeWindow, snapWindow, isMaximized, isSnapped, bounds, effectiveRect.x, effectiveRect.y, effectiveRect.width]);

  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, direction: string) => {
    const element = frame.current;
    if (!element || !e.isPrimary || e.button !== 0 || isMaximized || isSnapped) return;
    e.preventDefault();
    e.stopPropagation();
    focusWindow(win.id);
    gestureCleanup.current?.();
    element.dataset.windowGesture = 'resize';

    const mx = e.clientX, my = e.clientY;
    const { x, y, width, height } = effectiveRect;
    const minW = Math.min(280, bounds.width), minH = Math.min(200, bounds.height);
    let pending = 0;
    let lastEvent: PointerEvent | undefined;
    const resize = (event: PointerEvent) => {
      const dx = event.clientX - mx;
      const dy = event.clientY - my;
      let nx = x, ny = y, nw = width, nh = height;

      if (direction.includes('e')) nw = Math.max(minW, width + dx);
      if (direction.includes('s')) nh = Math.max(minH, height + dy);
      if (direction.includes('w')) { nw = Math.max(minW, width - dx); nx = x + width - nw; }
      if (direction.includes('n')) { nh = Math.max(minH, height - dy); ny = y + height - nh; }

      setWindowRect(win.id, { x: nx, y: ny, width: nw, height: nh });
    };

    gestureCleanup.current = trackPointer(e, event => {
      lastEvent = event;
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => resize(event));
    }, event => {
      cancelAnimationFrame(pending);
      delete element.dataset.windowGesture;
      gestureCleanup.current = undefined;
      if (event && lastEvent) resize(event);
    });
  }, [win.id, focusWindow, setWindowRect, isMaximized, isSnapped, effectiveRect, bounds]);

  const snapOverlayRect = snapZone === 'maximized' ? { x: 0, y: 0, width: bounds.width, height: bounds.height }
    : snapZone ? getSnapRect(snapZone, bounds) : null;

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
        ref={frame}
        className={`pageos-window-frame${mac ? ' mac-window-frame' : ''}${isMaximized ? ' maximized' : ''}`}
        data-active={mac ? active : undefined}
        style={{
          '--window-opacity': `${100 - transparency}%`,
          position: 'absolute',
          left: effectiveRect.x,
          top: effectiveRect.y,
          width: effectiveRect.width,
          height: effectiveRect.height,
          zIndex: win.zIndex,
          pointerEvents: win.isClosing || win.isMinimizing ? 'none' : 'auto',
          display: win.state === 'minimized' && !win.isMinimizing ? 'none' : 'flex',
          flexDirection: 'column',
          borderRadius: mac ? undefined : isMaximized ? 0 : 8,
          overflow: 'hidden',
          boxShadow: mac ? undefined : '0 8px 40px rgba(0,0,0,0.25), 0 2px 8px rgba(0,0,0,0.15)',
          border: mac || isMaximized ? undefined : '1px solid rgba(255,255,255,0.12)',
          animation: win.isClosing ? 'win-close 0.15s ease-in both'
            : win.isMinimizing ? (mac ? 'mac-window-to-dock 0.2s ease-in both' : 'win-minimize 0.2s ease-in both')
            : win.isRestoring && mac ? 'mac-window-from-dock 0.23s ease-out both'
            : 'win-open 0.2s cubic-bezier(0.25,0.8,0.25,1) both',
        } as React.CSSProperties}
        onPointerDown={() => focusWindow(win.id)}
      >
        <TitleBar
          window={win}
          onPointerDown={handleTitlebarPointerDown}
          onClose={() => closeWindow(win.id)}
          onMinimize={() => minimizeWindow(win.id)}
          onMaximize={() => maximizeWindow(win.id)}
          isMaximized={isMaximized}
        />

        {/* Content area */}
        <div
          className="pageos-window-content"
          style={{
            flex: 1,
            overflow: 'hidden',
            background: 'var(--window-background)',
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
                onPointerDown={(e) => handleResizePointerDown(e, dir)}
                data-resize-handle={dir}
                style={{
                  position: 'absolute',
                  cursor: `${dir === 'n' || dir === 's' ? 'ns' : dir === 'e' || dir === 'w' ? 'ew' : dir === 'ne' || dir === 'sw' ? 'nesw' : 'nwse'}-resize`,
                  zIndex: 10,
                  touchAction: 'none',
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
