import { isCodeFile } from '@/lib/codeFiles';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useSystemStore } from '@/store/system.store';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { fsApi } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import { fsBus } from '@/lib/fsBus';
import { desktopClipboard } from '@/lib/desktopClipboard';
import { appIcon, appRegistry } from '@/apps/registry';
import type { FSMeta } from '@/types/fs.types';
import { DesktopWidgets } from './DesktopWidgets';

const WALLPAPERS: Record<string, string> = {
  'coast': 'url(/wallpapers/blue-coast.jpg) center / cover no-repeat, linear-gradient(155deg, #93b8c6, #27758c 44%, #102b49)',
  default: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 40%, #0a3d6b 100%)',
  sunset: 'linear-gradient(135deg, #f093fb 0%, #f5576c 50%, #fda085 100%)',
  forest: 'linear-gradient(135deg, #134e5e 0%, #71b280 100%)',
  ocean: 'linear-gradient(135deg, #2980b9 0%, #6dd5fa 50%, #fff 100%)',
  night: 'linear-gradient(135deg, #000428 0%, #004e92 100%)',
  aurora: 'linear-gradient(135deg, #00c9ff 0%, #92fe9d 100%)',
};
const lakeWallpaper = 'url(/wallpapers/alpine-lake.jpg) center / cover no-repeat, linear-gradient(#3183be, #6ac3e4 54%, #177b8b)';

const ICON_W = 86;
const ICON_H = 92;
const GRID_GAP = 4;
const TOP_PAD = 16;
const LEFT_PAD = 16;
const STORAGE_KEY = 'pageos:desktop:positions';
const EMPTY_ITEMS: FSMeta[] = [];

type Pos = { x: number; y: number };
type PosMap = Record<string, Pos>;
type DesktopStyle = 'mac' | 'windows';
const positionKey = (style: DesktopStyle) => style === 'mac' ? `${STORAGE_KEY}:mac` : STORAGE_KEY;

function loadPositions(style: DesktopStyle): PosMap {
  try { return JSON.parse(localStorage.getItem(positionKey(style)) ?? '{}') as PosMap; }
  catch { return {}; }
}

function savePositions(style: DesktopStyle, map: PosMap): void {
  try { localStorage.setItem(positionKey(style), JSON.stringify(map)); } catch { /* ignore quota */ }
}

interface IconDescriptor {
  key: string;
  icon: React.ReactNode;
  label: string;
  item?: FSMeta;
  onOpen?: () => void;
}

/** Module-level flag: set to true when an in-progress drag is consumed by a
 *  folder drop, so the source's `dragend` skips writing a new free position
 *  (otherwise the icon would visually overlap the destination folder — bug #1). */
const dragConsumed = { value: false };

export const Desktop: React.FC = () => {
  const { settings } = useSystemStore();
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const openApp = useOpenApp();
  const { setDir, invalidate } = useFSStore();
  const items = useFSStore(state => state.cache['/Desktop'] ?? EMPTY_ITEMS);
  const [layoutPositions, setLayoutPositions] = useState(() => ({ mac: loadPositions('mac'), windows: loadPositions('windows') }));
  const [dragOverFolderUuid, setDragOverFolderUuid] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [renamingKey, setRenamingKey] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [desktopSize, setDesktopSize] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [clipboardEntry, setClipboardEntry] = useState(desktopClipboard.get());

  const mac = settings.desktopStyle !== 'windows';
  const style = mac ? 'mac' : 'windows';
  const positions = layoutPositions[style];
  const setPositions = useCallback((change: (current: PosMap) => PosMap) => {
    setLayoutPositions(current => ({ ...current, [style]: change(current[style]) }));
  }, [style]);
  useEffect(() => savePositions(style, positions), [style, positions]);
  const bg = settings.wallpaper === 'lake' || (mac && settings.wallpaper === 'default')
    ? lakeWallpaper : (WALLPAPERS[settings.wallpaper] ?? WALLPAPERS.default);

  const loadDesktop = useCallback(() => fsApi.list('/Desktop').then(data => setDir('/Desktop', data)), [setDir]);

  useEffect(() => { loadDesktop(); }, [loadDesktop]);
  useEffect(() => fsBus.on((path) => { if (path === '/Desktop' || path === '*') loadDesktop(); }), [loadDesktop]);
  useEffect(() => desktopClipboard.subscribe(setClipboardEntry), []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setDesktopSize({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const builtIns: IconDescriptor[] = useMemo(() => [
    { key: 'builtin:my-computer', icon: appIcon('my-computer'), label: mac ? '本机磁盘' : '我的电脑', onOpen: () => openApp('file-explorer', { initialPath: 'pageos://computer' }) },
    ...(mac ? [
      { key: 'builtin:vscode', icon: appRegistry.vscode.icon, label: appRegistry.vscode.name, onOpen: () => openApp('vscode') },
      { key: 'builtin:documents', icon: appIcon('folder'), label: '文档', onOpen: () => openApp('file-explorer', { initialPath: '/Documents' }) },
    ] : [
      { key: 'builtin:browser', icon: appRegistry.browser.icon, label: '浏览器', onOpen: () => openApp('browser') },
      { key: 'builtin:ai-chat', icon: appRegistry['ai-chat'].icon, label: 'AI 助手', onOpen: () => openApp('ai-chat') },
      { key: 'builtin:settings', icon: appRegistry.settings.icon, label: '设置', onOpen: () => openApp('settings') },
      { key: 'builtin:vscode', icon: appRegistry.vscode.icon, label: appRegistry.vscode.name, onOpen: () => openApp('vscode') },
      { key: 'builtin:wps-word', icon: appRegistry['wps-word'].icon, label: appRegistry['wps-word'].name, onOpen: () => openApp('wps-word') },
      { key: 'builtin:wps-excel', icon: appRegistry['wps-excel'].icon, label: appRegistry['wps-excel'].name, onOpen: () => openApp('wps-excel') },
      { key: 'builtin:media-player', icon: appRegistry['media-player'].icon, label: appRegistry['media-player'].name, onOpen: () => openApp('media-player') },
      { key: 'builtin:sticky-notes', icon: appRegistry['sticky-notes'].icon, label: appRegistry['sticky-notes'].name, onOpen: () => openApp('sticky-notes') },
      { key: 'builtin:recycle', icon: appIcon('recycle-bin'), label: '回收站', onOpen: () => openApp('file-explorer', { initialPath: '/Recycle Bin' }) },
    ]),
    ...['arcade-hall', 'cs16', 'star-hunter'].map(id => ({
      key: `builtin:${id}`, icon: appRegistry[id].icon, label: appRegistry[id].name, onOpen: () => openApp(id),
    })),
  ], [mac, openApp]);

  const allIcons: IconDescriptor[] = useMemo(() => {
    const fileIcons: IconDescriptor[] = items.map((item) => ({
      key: `file:${item.uuid}`,
      icon: getIconFor(item),
      label: item.name,
      item,
    }));
    return [...builtIns, ...fileIcons];
  }, [builtIns, items]);

  const layout = useMemo(() => computeLayout(allIcons, positions, desktopSize, mac), [allIcons, positions, desktopSize, mac]);

  const pasteHere = useCallback(async () => {
    const entry = desktopClipboard.get();
    if (!entry) return;
    if (entry.mode === 'copy') {
      const created = await fsApi.copy(entry.item.uuid, '/Desktop');
      if (!created) { useSystemStore.getState().addNotification({ title: '粘贴失败', body: '无法复制文件', type: 'error' }); return; }
    } else {
      const moved = await fsApi.move(entry.item.uuid, '/Desktop');
      if (!moved) { useSystemStore.getState().addNotification({ title: '粘贴失败', body: '无法移动文件', type: 'error' }); return; }
      desktopClipboard.clear();
    }
    invalidate('/Desktop');
    invalidate(entry.item.parent);
    loadDesktop();
  }, [invalidate, loadDesktop]);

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
      {
        label: '粘贴',
        icon: '\u{1F4CB}',
        disabled: !clipboardEntry,
        onClick: pasteHere,
      },
      { divider: true },
      { label: '整理图标 (自动排列)', icon: '\u{1F9F2}', onClick: () => setPositions(() => ({})) },
      { label: '刷新', icon: '\u{1F504}', onClick: () => { invalidate('/Desktop'); loadDesktop(); } },
      { divider: true },
      { label: '显示设置', icon: '\u2699\uFE0F', onClick: () => openApp('settings') },
    ]);
  };

  const movePosition = useCallback((key: string, p: Pos) => {
    setPositions(prev => ({ ...prev, [key]: p }));
  }, [setPositions]);

  const moveIntoFolder = useCallback(async (uuid: string, folder: FSMeta, sourceParent?: string) => {
    const target = folder.parent === '/' ? `/${folder.name}` : `${folder.parent}/${folder.name}`;
    const ok = await fsApi.move(uuid, target);
    if (!ok) {
      useSystemStore.getState().addNotification({ title: '移动失败', body: '无法移动到该文件夹', type: 'error' });
      return;
    }
    invalidate('/Desktop');
    if (sourceParent && sourceParent !== '/Desktop') invalidate(sourceParent);
    invalidate(target);
    if (sourceParent && sourceParent !== '/Desktop') fsBus.emit(sourceParent);
    fsBus.emit(target);
    setPositions((prev) => { const next = { ...prev }; delete next[`file:${uuid}`]; return next; });
    loadDesktop();
  }, [invalidate, loadDesktop, setPositions]);

  const pointerPointForEvent = useCallback((e: React.DragEvent): Pos => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: LEFT_PAD, y: TOP_PAD };
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  const dropPointForEvent = useCallback((e: React.DragEvent): Pos => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: LEFT_PAD, y: TOP_PAD };
    return {
      x: Math.max(0, Math.min(rect.width - ICON_W, e.clientX - rect.left - ICON_W / 2)),
      y: Math.max(0, Math.min(rect.height - ICON_H, e.clientY - rect.top - ICON_H / 2)),
    };
  }, []);

  const folderAtPointer = useCallback((e: React.DragEvent, draggedUuid: string): FSMeta | null => {
    const point = pointerPointForEvent(e);
    const hit = layout.find(({ icon, x, y }) => (
      icon.item?.type === 'directory'
      && icon.item.uuid !== draggedUuid
      && point.x >= x
      && point.x <= x + ICON_W
      && point.y >= y
      && point.y <= y + ICON_H
    ));
    return hit?.icon.item ?? null;
  }, [layout, pointerPointForEvent]);

  const handleDesktopDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes('application/x-pageos-uuid')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const uuid = e.dataTransfer.getData('application/x-pageos-uuid');
      setDragOverFolderUuid(uuid ? folderAtPointer(e, uuid)?.uuid ?? null : null);
    }
  }, [folderAtPointer]);

  const handleDesktopDrop = useCallback(async (e: React.DragEvent) => {
    if (dragConsumed.value) return;
    const uuid = e.dataTransfer.getData('application/x-pageos-uuid');
    if (!uuid) return;
    e.preventDefault();
    const sourceParent = e.dataTransfer.getData('application/x-pageos-parent');
    const targetFolder = folderAtPointer(e, uuid);
    if (targetFolder) {
      dragConsumed.value = true;
      setDragOverFolderUuid(null);
      await moveIntoFolder(uuid, targetFolder, sourceParent);
      return;
    }

    const existingDesktopItem = items.find((item) => item.uuid === uuid);
    const dropPoint = dropPointForEvent(e);

    if (!existingDesktopItem && sourceParent !== '/Desktop') {
      const moved = await fsApi.move(uuid, '/Desktop');
      if (!moved) {
        useSystemStore.getState().addNotification({ title: '移动失败', body: '无法移动到桌面', type: 'error' });
        return;
      }
      if (sourceParent) {
        invalidate(sourceParent);
        fsBus.emit(sourceParent);
      }
    }

    movePosition(`file:${uuid}`, dropPoint);
    invalidate('/Desktop');
    fsBus.emit('/Desktop');
    setDragOverFolderUuid(null);
    loadDesktop();
  }, [dropPointForEvent, folderAtPointer, invalidate, items, loadDesktop, moveIntoFolder, movePosition]);

  const startRename = (key: string) => { setSelectedKey(key); setRenamingKey(key); };

  return (
    <div
      ref={containerRef}
      className="pageos-desktop"
      style={{ background: bg }}
      onContextMenu={handleDesktopRightClick}
      onDragOver={handleDesktopDragOver}
      onDragLeave={(e) => { if (e.target === e.currentTarget) setDragOverFolderUuid(null); }}
      onDrop={handleDesktopDrop}
      onClick={(e) => { if (e.target === e.currentTarget) { closeMenu(); setSelectedKey(null); setRenamingKey(null); } }}
    >
      {mac && <DesktopWidgets />}
      {layout.map(({ icon, x, y }) => (
        <DesktopDraggableIcon
          key={icon.key}
          icon={icon}
          x={x}
          y={y}
          siblings={items}
          selected={selectedKey === icon.key}
          renaming={renamingKey === icon.key}
          onSelect={() => setSelectedKey(icon.key)}
          onStartRename={() => startRename(icon.key)}
          onStopRename={() => setRenamingKey(null)}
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

function ShortcutIcon({ item }: { item: FSMeta }) {
  const [appId, setAppId] = useState<string>();

  useEffect(() => {
    let active = true;
    void fsApi.read(item.uuid).then(content => {
      const shortcut = JSON.parse(content ?? '{}') as { appId?: string };
      if (active) setAppId(shortcut.appId);
    }).catch(() => { if (active) setAppId(undefined); });
    return () => { active = false; };
  }, [item.uuid, item.modifiedAt]);

  return appRegistry[appId ?? '']?.icon ?? appRegistry['file-explorer'].icon;
}

function getIconFor(item: FSMeta): React.ReactNode {
  if (item.type === 'directory') return appIcon('folder');
  if (item.mimeType === 'application/x-pageos-shortcut' || item.name.endsWith('.lnk')) return <ShortcutIcon item={item} />;
  if (item.mimeType === 'application/x-pageos-word' || /\.(docx?|wpsdoc)$/i.test(item.name)) return '\u{1F4DD}';
  if (item.mimeType === 'application/x-pageos-excel' || /\.(xlsx?|wpsxls)$/i.test(item.name)) return '\u{1F4CA}';
  if (item.mimeType.startsWith('image/')) return '\u{1F5BC}\uFE0F';
  if (item.mimeType.startsWith('video/')) return '\u{1F3AC}';
  if (item.mimeType.startsWith('audio/')) return '\u{1F3B5}';
  if (isCodeFile(item.name)) return appRegistry.vscode.icon;
  if (item.mimeType === 'text/plain') return '\u{1F4C4}';
  return '\u{1F4CE}';
}

interface LaidOutIcon { icon: IconDescriptor; x: number; y: number; }

function computeLayout(icons: IconDescriptor[], positions: PosMap, size: { width: number; height: number }, mac: boolean): LaidOutIcon[] {
  const left = mac ? Math.max(LEFT_PAD, size.width - ICON_W - 23) : LEFT_PAD;
  const top = mac ? 32 : TOP_PAD;
  const rowPitch = mac ? 112 : ICON_H + GRID_GAP;
  const direction = mac ? -1 : 1;
  const result: LaidOutIcon[] = [];
  const occupied = new Set<string>();
  const cellOf = (x: number, y: number) =>
    `${Math.round((x - left) / (direction * (ICON_W + GRID_GAP)))},${Math.round((y - top) / rowPitch)}`;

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

  const rowsPerCol = Math.max(1, Math.floor((size.height - top - (mac ? 96 : 8)) / rowPitch));
  let col = 0, row = 0;
  for (const ic of free) {
    while (occupied.has(`${col},${row}`)) {
      row++;
      if (row >= rowsPerCol) { row = 0; col++; }
    }
    const x = left + direction * col * (ICON_W + GRID_GAP);
    const y = top + row * rowPitch;
    result.push({ icon: ic, x, y });
    occupied.add(`${col},${row}`);
    row++;
    if (row >= rowsPerCol) { row = 0; col++; }
  }
  return result;
}

interface DraggableProps {
  icon: IconDescriptor;
  x: number;
  y: number;
  siblings: FSMeta[];
  selected: boolean;
  renaming: boolean;
  onSelect: () => void;
  onStartRename: () => void;
  onStopRename: () => void;
  onMoveTo: (p: Pos) => void;
  onDropOnFolder: (uuid: string, folder: FSMeta, sourceParent?: string) => void;
  isDropTarget: boolean;
  setHoverFolder: (uuid: string | null) => void;
  onChanged: () => void;
  openApp: (id: string, props?: Record<string, unknown>) => void;
}

const DesktopDraggableIcon: React.FC<DraggableProps> = ({
  icon, x, y, siblings, selected, renaming,
  onSelect, onStartRename, onStopRename,
  onMoveTo, onDropOnFolder, isDropTarget, setHoverFolder, onChanged, openApp,
}) => {
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const { invalidate } = useFSStore();
  const addNotification = useSystemStore((s) => s.addNotification);
  const [draftName, setNewName] = useState<string>();
  const newName = draftName ?? icon.label;
  const startRename = () => { setNewName(undefined); onStartRename(); };
  const dragOriginRef = useRef<{ dx: number; dy: number } | null>(null);
  const lastDragPosRef = useRef<Pos | null>(null);
  const [dragPosition, setDragPosition] = useState<Pos | null>(null);
  const pos = dragPosition ?? { x, y };
  const [dragging, setDragging] = useState(false);
  const renameTimerRef = useRef<number | null>(null);
  const lastClickAtRef = useRef<number>(0);
  useEffect(() => () => { if (renameTimerRef.current) window.clearTimeout(renameTimerRef.current); }, []);

  const handleOpen = async () => {
    if (icon.onOpen) { icon.onOpen(); return; }
    const item = icon.item;
    if (!item) return;
    if (item.type === 'directory') {
      openApp('file-explorer', { initialPath: `${item.parent === '/' ? '' : item.parent}/${item.name}` });
      return;
    }
    const mimeType = item.mimeType;
    if (mimeType === 'application/x-pageos-shortcut' || item.name.endsWith('.lnk')) {
      const content = await fsApi.read(item.uuid);
      try {
        const sc = JSON.parse(content ?? '{}') as { appId?: string };
        if (sc.appId) { openApp(sc.appId); return; }
        addNotification({ title: '打开失败', body: '快捷方式缺少目标应用', type: 'error' });
        return;
      } catch {
        addNotification({ title: '打开失败', body: '快捷方式文件已损坏', type: 'error' });
        return;
      }
    }
    if (mimeType === 'application/x-pageos-word' || /\.(docx?|wpsdoc)$/i.test(item.name)) {
      const content = await fsApi.read(item.uuid);
      openApp('wps-word', { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType } });
    } else if (mimeType === 'application/x-pageos-excel' || /\.(xlsx?|wpsxls)$/i.test(item.name)) {
      const content = await fsApi.read(item.uuid);
      openApp('wps-excel', { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType } });
    } else if (mimeType.startsWith('image/')) {
      const content = await fsApi.read(item.uuid);
      openApp('image-viewer', { initialFile: { uuid: item.uuid, name: item.name, content, mimeType } });
    } else if (mimeType.startsWith('audio/') || mimeType.startsWith('video/')) {
      const content = await fsApi.read(item.uuid);
      openApp('media-player', { initialFile: { uuid: item.uuid, name: item.name, content, mimeType } });
    } else {
      const content = await fsApi.read(item.uuid);
      openApp(isCodeFile(item.name) ? 'vscode' : 'notepad', { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType } });
    }
  };

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (renaming) return;
    const now = Date.now();
    const wasSelected = selected;
    onSelect();
    // Windows-style two-click rename: when an icon is already selected and you
    // click it again ≥ 500ms later, schedule rename mode after a 250ms delay.
    // A double-click cancels this timer (handleDoubleClick clears renameTimerRef).
    if (wasSelected && icon.item && now - lastClickAtRef.current > 500) {
      renameTimerRef.current = window.setTimeout(startRename, 250);
    }
    lastClickAtRef.current = now;
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (renameTimerRef.current) { window.clearTimeout(renameTimerRef.current); renameTimerRef.current = null; }
    handleOpen();
  };

  const handleRightClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    const item = icon.item;
    if (item) {
      const folderPath = item.type === 'directory' ? (item.parent === '/' ? `/${item.name}` : `${item.parent}/${item.name}`) : '';
      const entry = desktopClipboard.get();
      const sourcePath = entry?.item.type === 'directory'
        ? (entry.item.parent === '/' ? `/${entry.item.name}` : `${entry.item.parent}/${entry.item.name}`)
        : '';
      const canPasteIntoFolder = !!entry && item.type === 'directory'
        && (entry.item.type !== 'directory' || (folderPath !== sourcePath && !folderPath.startsWith(`${sourcePath}/`)));
      openMenu(e, [
        { label: '打开', icon: '\u{1F4C2}', onClick: handleOpen },
        { divider: true },
        {
          label: '复制', icon: '\u{1F4CB}',
          onClick: () => { desktopClipboard.set({ mode: 'copy', item }); addNotification({ title: '已复制', body: item.name, type: 'info', duration: 2000 }); },
        },
        {
          label: '剪切', icon: '\u2702\uFE0F',
          onClick: () => { desktopClipboard.set({ mode: 'cut', item }); addNotification({ title: '已剪切', body: item.name, type: 'info', duration: 2000 }); },
        },
        ...(item.type === 'directory' ? [{
          label: '粘贴到此文件夹', icon: '\u{1F4E5}', disabled: !canPasteIntoFolder,
          onClick: async () => {
            const current = desktopClipboard.get();
            if (!current) return;
            const result = current.mode === 'cut'
              ? await fsApi.move(current.item.uuid, folderPath)
              : await fsApi.copy(current.item.uuid, folderPath);
            if (!result) { addNotification({ title: '粘贴失败', body: current.item.name, type: 'error' }); return; }
            if (current.mode === 'cut') desktopClipboard.clear();
            invalidate('/Desktop');
            invalidate(folderPath);
            invalidate(current.item.parent);
            fsBus.emit(folderPath);
            fsBus.emit(current.item.parent);
            onChanged();
            addNotification({ title: current.mode === 'cut' ? '已移动' : '已复制', body: result.name, type: 'success', duration: 1800 });
          },
        }] : []),
        { divider: true },
        { label: '重命名', icon: '\u270F\uFE0F', onClick: startRename },
        {
          label: '删除（移到回收站）', icon: '\u{1F5D1}\uFE0F', danger: true,
          onClick: async () => {
            // Move to recycle bin instead of permanent delete so it can be restored.
            const ok = await fsApi.move(item.uuid, '/Recycle Bin', { setOriginalParent: true });
            if (ok) { invalidate('/Desktop'); invalidate('/Recycle Bin'); onChanged(); }
            else addNotification({ title: '删除失败', body: '无法移动到回收站', type: 'error' });
          },
        },
      ]);
    } else {
      openMenu(e, [{ label: '打开', icon: '\u{1F4C2}', onClick: handleOpen }]);
    }
  };

  const commitRename = async () => {
    const item = icon.item;
    const trimmed = newName.trim();
    if (!item) { onStopRename(); return; }
    if (!trimmed || trimmed === item.name) { onStopRename(); return; }
    if (siblings.some((s) => s.uuid !== item.uuid && s.name.toLowerCase() === trimmed.toLowerCase())) {
      addNotification({ title: '重命名失败', body: `「${trimmed}」已存在，请使用其他名称`, type: 'warning' });
      setNewName(item.name);
      onStopRename();
      return;
    }
    const ok = await fsApi.rename(item.uuid, trimmed);
    if (ok) { invalidate('/Desktop'); onChanged(); }
    else addNotification({ title: '重命名失败', body: '服务器拒绝修改', type: 'error' });
    onStopRename();
  };

  const onDragStart = (e: React.DragEvent) => {
    if (renaming) { e.preventDefault(); return; }
    dragConsumed.value = false;
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    dragOriginRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    lastDragPosRef.current = pos;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-pageos-desktop-key', icon.key);
    e.dataTransfer.setData('text/plain', icon.label);
    if (icon.item) {
      e.dataTransfer.setData('application/x-pageos-uuid', icon.item.uuid);
      e.dataTransfer.setData('application/x-pageos-parent', icon.item.parent);
    }
    const ghost = document.createElement('div');
    ghost.style.cssText = 'position:absolute;top:-9999px';
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 0, 0);
    setTimeout(() => ghost.remove(), 0);
    setDragging(true);
  };

  const onDrag = (e: React.DragEvent) => {
    if (!dragOriginRef.current) return;
    if (e.clientX === 0 && e.clientY === 0) return;
    const parent = (e.currentTarget as HTMLDivElement).parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width - ICON_W, e.clientX - rect.left - dragOriginRef.current.dx));
    const y = Math.max(0, Math.min(rect.height - ICON_H, e.clientY - rect.top - dragOriginRef.current.dy));
    const next = { x, y };
    lastDragPosRef.current = next;
    setDragPosition(next);
  };

  const onDragEnd = () => {
    // If the drop was consumed by a folder, don't save a free position
    // (otherwise the icon visually overlaps the destination — bug #1).
    if (dragOriginRef.current && !dragConsumed.value) {
      const finalPos = lastDragPosRef.current ?? pos;
      onMoveTo(finalPos);
    }
    setDragPosition(null);
    dragOriginRef.current = null;
    lastDragPosRef.current = null;
    dragConsumed.value = false;
    setDragging(false);
    setHoverFolder(null);
  };

  const isFolder = icon.item?.type === 'directory';

  const onDropOnSelf = (e: React.DragEvent) => {
    if (!isFolder || !icon.item) return;
    const uuid = e.dataTransfer.getData('application/x-pageos-uuid');
    if (uuid && uuid !== icon.item.uuid) {
      e.preventDefault();
      e.stopPropagation();
      dragConsumed.value = true;
      onDropOnFolder(uuid, icon.item, e.dataTransfer.getData('application/x-pageos-parent'));
    }
    setHoverFolder(null);
  };

  return (
    <>
      <div
        className="desktop-icon"
        role="button"
        tabIndex={renaming ? -1 : 0}
        aria-label={icon.label}
        onKeyDown={event => {
          if (!renaming && event.key === 'Enter') { event.preventDefault(); void handleOpen(); }
          if (!renaming && icon.item && event.key === 'F2') { event.preventDefault(); startRename(); }
        }}
        draggable={!renaming}
        onDragStart={onDragStart}
        onDrag={onDrag}
        onDragEnd={onDragEnd}
        onDragOver={(e) => { if (isFolder) { e.preventDefault(); setHoverFolder(icon.item!.uuid); } }}
        onDragLeave={() => { if (isFolder) setHoverFolder(null); }}
        onDrop={onDropOnSelf}
        onClick={handleClick}
        onDoubleClick={handleDoubleClick}
        onContextMenu={handleRightClick}
        style={{
          position: 'absolute',
          left: pos.x,
          top: pos.y,
          width: ICON_W,
          opacity: dragging ? 0.6 : 1,
          pointerEvents: undefined,
          background: isDropTarget
            ? 'rgba(0,120,212,0.45)'
            : selected
              ? 'rgba(0,120,212,0.25)'
              : undefined,
          outline: isDropTarget
            ? '1px dashed rgba(255,255,255,0.85)'
            : selected
              ? '1px solid rgba(0,120,212,0.6)'
              : undefined,
          borderRadius: 4,
          transition: dragging ? 'none' : 'left 0.15s ease, top 0.15s ease',
          zIndex: dragging ? 10 : selected ? 2 : 1,
        }}
      >
        <span className="desktop-icon-art" style={{ fontSize: typeof icon.icon === 'string' ? 32 : undefined }}>
          {icon.icon}
        </span>
        {renaming ? (
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') { setNewName(icon.label); onStopRename(); }
            }}
            style={{
              background: 'rgba(0,0,0,0.6)', border: '1px solid #0078d4',
              borderRadius: 2, color: 'white', textAlign: 'center',
              fontSize: 11, width: 70, outline: 'none',
            }}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="desktop-icon-label">
            {icon.label.length > 12 ? icon.label.slice(0, 12) + '\u2026' : icon.label}
          </span>
        )}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </>
  );
};
