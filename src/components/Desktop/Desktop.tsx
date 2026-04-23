import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSystemStore } from '@/store/system.store';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { fsApi } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import { fsBus } from '@/lib/fsBus';
import type { FSMeta } from '@/types/fs.types';

const WALLPAPERS: Record<string, string> = {
  default: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 40%, #0a3d6b 100%)',
  sunset: 'linear-gradient(135deg, #f093fb 0%, #f5576c 50%, #fda085 100%)',
  forest: 'linear-gradient(135deg, #134e5e 0%, #71b280 100%)',
  ocean: 'linear-gradient(135deg, #2980b9 0%, #6dd5fa 50%, #fff 100%)',
  night: 'linear-gradient(135deg, #000428 0%, #004e92 100%)',
  aurora: 'linear-gradient(135deg, #00c9ff 0%, #92fe9d 100%)',
};

/* ──────────────────────────────────────────────────────────────────────────
 * Desktop layout – Windows-like grid + free positioning.
 *  - Each icon has a stable `key` (e.g. "builtin:file-explorer" or "file:<uuid>").
 *  - Positions live in localStorage as `{ key: { x, y } }`.
 *  - Icons without a saved position auto-flow into the grid (column-major,
 *    matching the original Windows behavior).
 * ────────────────────────────────────────────────────────────────────────── */
const ICON_W = 86;
const ICON_H = 92;
const GRID_GAP = 4;
const TOP_PAD = 16;
const LEFT_PAD = 16;
const STORAGE_KEY = 'pageos:desktop:positions';

type Pos = { x: number; y: number };
type PosMap = Record<string, Pos>;

function loadPositions(): PosMap {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as PosMap; }
  catch { return {}; }
}

function savePositions(map: PosMap): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch { /* ignore quota */ }
}

interface IconDescriptor {
  key: string;
  emoji: string;
  label: string;
  /** Filesystem item if this icon is backed by one. */
  item?: FSMeta;
  /** Used by built-in icons. */
  onOpen?: () => void;
}

export const Desktop: React.FC = () => {
  const { settings } = useSystemStore();
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const openApp = useOpenApp();
  const { cache, setDir, invalidate } = useFSStore();
  const [items, setItems] = useState<FSMeta[]>([]);
  const [positions, setPositions] = useState<PosMap>(() => loadPositions());
  const [dragOverFolderUuid, setDragOverFolderUuid] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerH, setContainerH] = useState<number>(800);

  const bg = WALLPAPERS[settings.wallpaper] ?? WALLPAPERS.default;

  const loadDesktop = useCallback(async () => {
    const data = await fsApi.list('/Desktop');
    setDir('/Desktop', data);
    setItems(data);
  }, [setDir]);

  useEffect(() => { loadDesktop(); }, [loadDesktop]);
  useEffect(() => { if (cache['/Desktop']) setItems(cache['/Desktop']); }, [cache]);

  // Listen to global fs changes (shortcut created from Start menu, periodic sync).
  useEffect(() => fsBus.on((path) => { if (path === '/Desktop' || path === '*') loadDesktop(); }), [loadDesktop]);

  useEffect(() => {
    const update = () => { if (containerRef.current) setContainerH(containerRef.current.clientHeight); };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const builtIns: IconDescriptor[] = useMemo(() => [
    { key: 'builtin:my-computer', emoji: '\u{1F4BB}', label: '我的电脑', onOpen: () => openApp('file-explorer') },
    { key: 'builtin:ai-chat', emoji: '\u{1F916}', label: 'AI 助手', onOpen: () => openApp('ai-chat') },
    { key: 'builtin:settings', emoji: '\u2699\uFE0F', label: '设置', onOpen: () => openApp('settings') },
    { key: 'builtin:recycle', emoji: '\u{1F5D1}\uFE0F', label: '回收站', onOpen: () => openApp('file-explorer', { initialPath: '/Recycle Bin' }) },
  ], [openApp]);

  const allIcons: IconDescriptor[] = useMemo(() => {
    const fileIcons: IconDescriptor[] = items.map((item) => ({
      key: `file:${item.uuid}`,
      emoji: getEmojiFor(item),
      label: item.name,
      item,
    }));
    return [...builtIns, ...fileIcons];
  }, [builtIns, items]);

  const layout = useMemo(() => computeLayout(allIcons, positions, containerH), [allIcons, positions, containerH]);

  const handleDesktopRightClick = (e: React.MouseEvent) => {
    if (e.target !== e.currentTarget) return;
    openMenu(e, [
      {
        label: '新建文件夹', icon: '\u{1F4C1}',
        onClick: async () => { await fsApi.create('/Desktop', '新建文件夹', 'directory'); invalidate('/Desktop'); loadDesktop(); },
      },
      {
        label: '新建文本文件', icon: '\u{1F4C4}',
        onClick: async () => { await fsApi.create('/Desktop', '新建文本文档.txt', 'file', 'text/plain'); invalidate('/Desktop'); loadDesktop(); },
      },
      { divider: true },
      { label: '整理图标 (自动排列)', icon: '\u{1F9F2}', onClick: () => { setPositions({}); savePositions({}); } },
      { divider: true },
      { label: '刷新', icon: '\u{1F504}', onClick: () => { invalidate('/Desktop'); loadDesktop(); } },
      { divider: true },
      { label: '显示设置', icon: '\u2699\uFE0F', onClick: () => openApp('settings') },
    ]);
  };

  const movePosition = (key: string, p: Pos) => {
    setPositions((prev) => {
      const next = { ...prev, [key]: p };
      savePositions(next);
      return next;
    });
  };

  const moveIntoFolder = async (uuid: string, folder: FSMeta) => {
    const target = folder.parent === '/' ? `/${folder.name}` : `${folder.parent}/${folder.name}`;
    await fsApi.move(uuid, target);
    invalidate('/Desktop');
    invalidate(target);
    // Drop the moved icon's stored position so it reflows on return.
    setPositions((prev) => { const next = { ...prev }; delete next[`file:${uuid}`]; savePositions(next); return next; });
    loadDesktop();
  };

  return (
    <div
      ref={containerRef}
      style={{ position: 'fixed', inset: 0, bottom: 48, background: bg, overflow: 'hidden' }}
      onContextMenu={handleDesktopRightClick}
      onClick={(e) => { if (e.target === e.currentTarget) closeMenu(); }}
    >
      {layout.map(({ icon, x, y }) => (
        <DesktopDraggableIcon
          key={icon.key}
          icon={icon}
          x={x}
          y={y}
          onMoveTo={(p) => movePosition(icon.key, p)}
          onDropOnFolder={moveIntoFolder}
          isDropTarget={dragOverFolderUuid === icon.item?.uuid}
          setHoverFolder={setDragOverFolderUuid}
          onChanged={loadDesktop}
          openApp={openApp}
        />
      ))}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </div>
  );
};

/* ── helpers ─────────────────────────────────────────────────────────────── */

function getEmojiFor(item: FSMeta): string {
  if (item.type === 'directory') return '\u{1F4C1}';
  if (item.mimeType === 'application/x-pageos-shortcut' || item.name.endsWith('.lnk')) return '\u{1F517}';
  if (item.mimeType.startsWith('image/')) return '\u{1F5BC}\uFE0F';
  if (item.mimeType.startsWith('video/')) return '\u{1F3AC}';
  if (item.mimeType.startsWith('audio/')) return '\u{1F3B5}';
  if (item.mimeType === 'text/plain') return '\u{1F4C4}';
  return '\u{1F4CE}';
}

interface LaidOutIcon { icon: IconDescriptor; x: number; y: number; }

function computeLayout(icons: IconDescriptor[], positions: PosMap, containerHeight: number): LaidOutIcon[] {
  const result: LaidOutIcon[] = [];
  const occupied = new Set<string>();
  const cellOf = (x: number, y: number) =>
    `${Math.round((x - LEFT_PAD) / (ICON_W + GRID_GAP))},${Math.round((y - TOP_PAD) / (ICON_H + GRID_GAP))}`;

  const free: IconDescriptor[] = [];
  for (const ic of icons) {
    const p = positions[ic.key];
    if (p) {
      result.push({ icon: ic, x: p.x, y: p.y });
      occupied.add(cellOf(p.x, p.y));
    } else {
      free.push(ic);
    }
  }

  const rowsPerCol = Math.max(1, Math.floor((containerHeight - TOP_PAD - 8) / (ICON_H + GRID_GAP)));
  let col = 0, row = 0;
  for (const ic of free) {
    while (occupied.has(`${col},${row}`)) {
      row++;
      if (row >= rowsPerCol) { row = 0; col++; }
    }
    const x = LEFT_PAD + col * (ICON_W + GRID_GAP);
    const y = TOP_PAD + row * (ICON_H + GRID_GAP);
    result.push({ icon: ic, x, y });
    occupied.add(`${col},${row}`);
    row++;
    if (row >= rowsPerCol) { row = 0; col++; }
  }
  return result;
}

/* ── Draggable icon ──────────────────────────────────────────────────────── */

interface DraggableProps {
  icon: IconDescriptor;
  x: number;
  y: number;
  onMoveTo: (p: Pos) => void;
  onDropOnFolder: (uuid: string, folder: FSMeta) => void;
  isDropTarget: boolean;
  setHoverFolder: (uuid: string | null) => void;
  onChanged: () => void;
  openApp: (id: string, props?: Record<string, unknown>) => void;
}

const DesktopDraggableIcon: React.FC<DraggableProps> = ({
  icon, x, y, onMoveTo, onDropOnFolder, isDropTarget, setHoverFolder, onChanged, openApp,
}) => {
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const { invalidate } = useFSStore();
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(icon.label);
  const dragOriginRef = useRef<{ dx: number; dy: number } | null>(null);
  const [pos, setPos] = useState<Pos>({ x, y });
  const [dragging, setDragging] = useState(false);
  useEffect(() => { setPos({ x, y }); }, [x, y]);

  const handleOpen = async () => {
    if (icon.onOpen) { icon.onOpen(); return; }
    const item = icon.item;
    if (!item) return;
    if (item.type === 'directory') {
      openApp('file-explorer', { initialPath: `${item.parent === '/' ? '' : item.parent}/${item.name}` });
      return;
    }
    const mimeType = item.mimeType;
    // PageOS shortcut: read JSON and open referenced app
    if (mimeType === 'application/x-pageos-shortcut' || item.name.endsWith('.lnk')) {
      const content = await fsApi.read(item.uuid);
      try {
        const sc = JSON.parse(content ?? '{}') as { appId?: string };
        if (sc.appId) { openApp(sc.appId); return; }
      } catch { /* fall through to text open */ }
    }
    if (mimeType.startsWith('image/')) {
      const content = await fsApi.read(item.uuid);
      openApp('image-viewer', { initialFile: { uuid: item.uuid, name: item.name, content, mimeType } });
    } else if (mimeType.startsWith('audio/') || mimeType.startsWith('video/')) {
      const content = await fsApi.read(item.uuid);
      openApp('media-player', { initialFile: { uuid: item.uuid, name: item.name, content, mimeType } });
    } else {
      const content = await fsApi.read(item.uuid);
      openApp('notepad', { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType } });
    }
  };

  const handleRightClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const item = icon.item;
    if (item) {
      openMenu(e, [
        { label: '打开', icon: '\u{1F4C2}', onClick: handleOpen },
        { divider: true },
        { label: '重命名', icon: '\u270F\uFE0F', onClick: () => setRenaming(true) },
        {
          label: '删除', icon: '\u{1F5D1}\uFE0F', danger: true,
          onClick: async () => { await fsApi.delete(item.uuid); invalidate('/Desktop'); onChanged(); },
        },
      ]);
    } else {
      openMenu(e, [{ label: '打开', icon: '\u{1F4C2}', onClick: handleOpen }]);
    }
  };

  const commitRename = async () => {
    const item = icon.item;
    if (item && newName.trim() && newName !== item.name) {
      await fsApi.rename(item.uuid, newName.trim());
      invalidate('/Desktop');
      onChanged();
    }
    setRenaming(false);
  };

  // Native HTML5 DnD so we can both reposition and drop into folders.
  const onDragStart = (e: React.DragEvent) => {
    if (renaming) { e.preventDefault(); return; }
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    dragOriginRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    e.dataTransfer.effectAllowed = 'move';
    if (icon.item) e.dataTransfer.setData('application/x-pageos-uuid', icon.item.uuid);
    // Hide default drag image so the icon "follows" the cursor smoothly.
    const ghost = document.createElement('div');
    ghost.style.cssText = 'position:absolute;top:-9999px';
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 0, 0);
    setTimeout(() => ghost.remove(), 0);
    setDragging(true);
  };

  const onDrag = (e: React.DragEvent) => {
    if (!dragOriginRef.current) return;
    if (e.clientX === 0 && e.clientY === 0) return; // browser fires a final 0,0 event
    const parent = (e.currentTarget as HTMLDivElement).parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width - ICON_W, e.clientX - rect.left - dragOriginRef.current.dx));
    const y = Math.max(0, Math.min(rect.height - ICON_H, e.clientY - rect.top - dragOriginRef.current.dy));
    setPos({ x, y });
  };

  const onDragEnd = () => {
    if (dragOriginRef.current) {
      // Snap to nearest grid cell – feels more like Windows.
      const snapped: Pos = {
        x: Math.round((pos.x - LEFT_PAD) / (ICON_W + GRID_GAP)) * (ICON_W + GRID_GAP) + LEFT_PAD,
        y: Math.round((pos.y - TOP_PAD) / (ICON_H + GRID_GAP)) * (ICON_H + GRID_GAP) + TOP_PAD,
      };
      setPos(snapped);
      onMoveTo(snapped);
    }
    dragOriginRef.current = null;
    setDragging(false);
    setHoverFolder(null);
  };

  const isFolder = icon.item?.type === 'directory';

  const onDropOnSelf = (e: React.DragEvent) => {
    if (!isFolder || !icon.item) return;
    const uuid = e.dataTransfer.getData('application/x-pageos-uuid');
    if (uuid && uuid !== icon.item.uuid) {
      e.preventDefault();
      onDropOnFolder(uuid, icon.item);
    }
    setHoverFolder(null);
  };

  return (
    <>
      <div
        className="desktop-icon"
        draggable={!renaming}
        onDragStart={onDragStart}
        onDrag={onDrag}
        onDragEnd={onDragEnd}
        onDragOver={(e) => { if (isFolder) { e.preventDefault(); setHoverFolder(icon.item!.uuid); } }}
        onDragLeave={() => { if (isFolder) setHoverFolder(null); }}
        onDrop={onDropOnSelf}
        onDoubleClick={handleOpen}
        onContextMenu={handleRightClick}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          left: pos.x,
          top: pos.y,
          width: ICON_W,
          opacity: dragging ? 0.6 : 1,
          background: isDropTarget ? 'rgba(0,120,212,0.35)' : undefined,
          outline: isDropTarget ? '1px dashed rgba(255,255,255,0.7)' : undefined,
          transition: dragging ? 'none' : 'left 0.15s ease, top 0.15s ease',
          zIndex: dragging ? 10 : 1,
        }}
      >
        <span style={{ fontSize: 32, pointerEvents: 'none' }}>{icon.emoji}</span>
        {renaming ? (
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(false); }}
            style={{
              background: 'rgba(0,0,0,0.5)', border: '1px solid #0078d4',
              borderRadius: 2, color: 'white', textAlign: 'center',
              fontSize: 11, width: 70, outline: 'none',
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span style={{ fontSize: 11, lineHeight: '14px', wordBreak: 'break-all', textAlign: 'center', pointerEvents: 'none' }}>
            {icon.label.length > 12 ? icon.label.slice(0, 12) + '\u2026' : icon.label}
          </span>
        )}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </>
  );
};
