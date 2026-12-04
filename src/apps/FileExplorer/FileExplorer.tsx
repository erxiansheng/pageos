import { useWindowStore } from '@/store/window.store';
import { FileIcon } from '@/components/FileIcon/FileIcon';
import { appIcon } from '@/apps/registry';
import { isCodeFile } from '@/lib/codeFiles';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { AppProps } from '@/types/app.types';
import type { FSMeta } from '@/types/fs.types';
import { fsApi, type KVStats } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import { fsBus } from '@/lib/fsBus';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { modal } from '@/components/Modal/Modal';
import { desktopClipboard } from '@/lib/desktopClipboard';
import { useSystemStore } from '@/store/system.store';
import { useAuthStore } from '@/store/auth.store';
import {
  ChevronRight, ChevronLeft, Home, Grid, List, Upload, Trash2, RotateCcw,
  HardDrive, Database, RefreshCw,
} from 'lucide-react';

const COMPUTER_PATH = 'dasbos://computer';

const ROOT_DIRS = [
  { path: COMPUTER_PATH, label: '我的电脑', icon: 'my-computer' },
  { path: '/Desktop', label: '桌面', icon: 'folder' },
  { path: '/Documents', label: '文档', icon: 'folder' },
  { path: '/Pictures', label: '图片', icon: 'folder' },
  { path: '/Music', label: '音乐', icon: 'folder' },
  { path: '/Videos', label: '视频', icon: 'folder' },
  { path: '/Downloads', label: '下载', icon: 'folder' },
  { path: '/Recycle Bin', label: '回收站', icon: 'recycle-bin' },
];

const TRASH_PATH = '/Recycle Bin';
const KV_LIMIT_BYTES = 1024 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index++; }
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

const EMPTY_DIRECTORY: FSMeta[] = [];

// In-memory thumbnail cache: uuid -> dataURL
const thumbCache = new Map<string, string>();

const ImageThumb: React.FC<{ meta: FSMeta; size: number }> = ({ meta, size }) => {
  const [src, setSrc] = useState<string | null>(thumbCache.get(meta.uuid) ?? null);
  useEffect(() => {
    if (src) return;
    let alive = true;
    fsApi.read(meta.uuid).then(content => {
      if (!alive || !content) return;
      const url = content.startsWith('data:') ? content : `data:${meta.mimeType};base64,${content}`;
      thumbCache.set(meta.uuid, url);
      setSrc(url);
    });
    return () => { alive = false; };
  }, [meta.uuid, meta.mimeType, src]);
  if (!src) return <div style={{ width: size, height: size, background: 'var(--win-surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.4 }}>🖼️</div>;
  return <img src={src} alt={meta.name} style={{ width: size, height: size, objectFit: 'cover', borderRadius: 4, background: 'var(--win-surface-2)' }} />;
};

export const FileExplorer: React.FC<AppProps> = ({ initialPath, windowId }) => {
  const explorer = useRef<HTMLDivElement>(null);
  const initialExplorerPath = (initialPath as string) ?? '/Desktop';
  const [path, setPath] = useState<string>(initialExplorerPath);
  const [history, setHistory] = useState<string[]>([initialExplorerPath]);
  const [histIdx, setHistIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const directory = useFSStore(state => state.cache[path]);
  const items = directory ?? EMPTY_DIRECTORY;
  const [selected, setSelected] = useState<string | null>(null);
  const [failedPath, setFailedPath] = useState<string>();
  const directoryRequests = useRef(new Map<string, symbol>());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [clipboard, setClipboard] = useState<{ uuid: string; mode: 'copy' | 'cut' } | null>(() => {
    const e = desktopClipboard.get();
    return e ? { uuid: e.item.uuid, mode: e.mode } : null;
  });
  const [dragOver, setDragOver] = useState(false);
  const [dragOverFolder, setDragOverFolder] = useState<string | null>(null);
  const [storage, setStorage] = useState<StorageEstimate>();
  const { isAuthenticated, openLogin } = useAuthStore();
  const [kvStats, setKvStats] = useState<KVStats | null>(null);
  const [kvLoading, setKvLoading] = useState(false);
  const [kvPrefix, setKvPrefix] = useState('');
  const setDir = useFSStore(state => state.setDir);
  const invalidate = useFSStore(state => state.invalidate);
  const addNotification = useSystemStore((s) => s.addNotification);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const openApp = useOpenApp();
  const isComputer = path === COMPUTER_PATH;
  const inTrash = path === TRASH_PATH;
  const renameTimerRef = useRef<number | null>(null);
  const justOpenedRef = useRef<number>(0);

  const cancelRenameTimer = () => {
    if (renameTimerRef.current) { clearTimeout(renameTimerRef.current); renameTimerRef.current = null; }
  };

  const handleItemClick = (item: FSMeta) => {
    cancelRenameTimer();
    // If already selected & not just freshly opened (anti dblclick), schedule rename
    if (selected === item.uuid && !inTrash && Date.now() - justOpenedRef.current > 700) {
      renameTimerRef.current = window.setTimeout(() => {
        setRenaming(item.uuid); setNewName(item.name);
      }, 600);
    } else {
      setSelected(item.uuid);
    }
  };

  const handleItemDoubleClick = (item: FSMeta) => {
    cancelRenameTimer();
    justOpenedRef.current = Date.now();
    if (!inTrash) openItem(item);
  };

  const loadDir = useCallback(async (p: string) => {
    if (p === COMPUTER_PATH) return;
    const request = Symbol(p);
    directoryRequests.current.set(p, request);
    try {
      const data = await fsApi.list(p);
      if (directoryRequests.current.get(p) !== request) return;
      setDir(p, data);
      setFailedPath(current => current === p ? undefined : current);
    } catch {
      if (directoryRequests.current.get(p) === request) setFailedPath(p);
    } finally {
      if (directoryRequests.current.get(p) === request) directoryRequests.current.delete(p);
    }
  }, [setDir]);

  const loadKvStats = useCallback(async (prefix = kvPrefix) => {
    setKvLoading(true);
    try {
      setStorage(await navigator.storage?.estimate());
      setKvStats(isAuthenticated ? await fsApi.kvStats(prefix) : null);
    } catch {
      setKvStats(null);
    } finally {
      setKvLoading(false);
    }
  }, [isAuthenticated, kvPrefix]);

  useEffect(() => { loadDir(path); }, [path, loadDir]);
  useEffect(() => { if (isComputer) loadKvStats(); }, [isComputer, loadKvStats]);

  // React to background sync / cross-app fs mutations.
  useEffect(() => fsBus.on((p) => { if (p === path || p === '*') loadDir(path); }), [path, loadDir]);
  useEffect(() => desktopClipboard.subscribe((e) => {
    setClipboard(e ? { uuid: e.item.uuid, mode: e.mode } : null);
  }), []);

  const navigate = (newPath: string) => {
    if (path === newPath) return;
    cancelRenameTimer();
    setRenaming(null);
    const newHist = history.slice(0, histIdx + 1);
    newHist.push(newPath);
    setHistory(newHist); setHistIdx(newHist.length - 1);
    setPath(newPath); setSelected(null);
  };

  const goBack = () => { if (histIdx > 0) { setHistIdx(histIdx - 1); setPath(history[histIdx - 1]); setSelected(null); } };
  const goForward = () => { if (histIdx < history.length - 1) { setHistIdx(histIdx + 1); setPath(history[histIdx + 1]); setSelected(null); } };

  const refresh = () => {
    if (isComputer) { loadKvStats(); return; }
    invalidate(path); loadDir(path);
  };

  const itemPath = (item: FSMeta) => item.parent === '/' ? `/${item.name}` : `${item.parent}/${item.name}`;

  const canPasteInto = useCallback((targetPath: string) => {
    const entry = desktopClipboard.get();
    if (!entry) return false;
    if (entry.item.type !== 'directory') return true;
    const sourcePath = itemPath(entry.item);
    return targetPath !== sourcePath && !targetPath.startsWith(`${sourcePath}/`);
  }, []);

  const pasteTo = useCallback(async (targetPath: string) => {
    const entry = desktopClipboard.get();
    if (!entry) return;
    if (!canPasteInto(targetPath)) {
      addNotification({ title: '无法粘贴', body: '不能把文件夹粘贴到它自己或它的子文件夹中', type: 'warning' });
      return;
    }
    const result = entry.mode === 'cut'
      ? await fsApi.move(entry.item.uuid, targetPath)
      : await fsApi.copy(entry.item.uuid, targetPath);
    if (!result) {
      addNotification({ title: '粘贴失败', body: entry.item.name, type: 'error' });
      return;
    }
    if (entry.mode === 'cut') desktopClipboard.clear();
    invalidate(targetPath);
    invalidate(entry.item.parent);
    fsBus.emit(targetPath);
    fsBus.emit(entry.item.parent);
    refresh();
    addNotification({ title: entry.mode === 'cut' ? '已移动' : '已复制', body: result.name, type: 'success', duration: 1800 });
  }, [addNotification, canPasteInto, invalidate, refresh]);

  const deleteKvKey = async (key: string) => {
    if (!(await modal.confirm(`删除 KV 键「${key}」？\n这会直接影响云端数据，请确认你知道它的用途。`, { title: '删除 KV 键', danger: true, okText: '删除' }))) return;
    const ok = await fsApi.deleteKvKey(key);
    if (!ok) { addNotification({ title: '删除失败', body: key, type: 'error' }); return; }
    addNotification({ title: '已删除 KV 键', body: key, type: 'success', duration: 1800 });
    if (key.startsWith('fs:')) fsBus.emit('*');
    loadKvStats();
  };

  const moveUuidToPath = useCallback(async (uuid: string, targetPath: string) => {
    if (inTrash || isComputer) return;
    const source = items.find((candidate) => candidate.uuid === uuid);
    if (source) {
      const sourcePath = itemPath(source);
      if (source.parent === targetPath) return;
      if (source.type === 'directory' && (targetPath === sourcePath || targetPath.startsWith(`${sourcePath}/`))) {
        addNotification({ title: '无法移动', body: '不能把文件夹移动到它自己或它的子文件夹中', type: 'warning' });
        return;
      }
    }
    const result = await fsApi.move(uuid, targetPath);
    if (!result) { addNotification({ title: '移动失败', body: '无法移动到该文件夹', type: 'error' }); return; }
    invalidate(targetPath);
    if (source) invalidate(source.parent);
    fsBus.emit(targetPath);
    if (source) fsBus.emit(source.parent);
    refresh();
    addNotification({ title: '已移动', body: result.name, type: 'success', duration: 1400 });
  }, [addNotification, inTrash, invalidate, isComputer, items, refresh]);

  const openItem = async (item: FSMeta) => {
    if (item.type === 'directory') {
      navigate(`${item.parent === '/' ? '' : item.parent}/${item.name}`);
      return;
    }
    const content = await fsApi.read(item.uuid).catch(() => null);
    if (content === null) {
      addNotification({ title: '无法打开文件', body: item.name, type: 'error' });
      return;
    }
    const fileProps = { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType: item.mimeType } };
    const m = item.mimeType;
    if (/^application\/x-(?:dasbos|pageos)-word$/.test(m) || /\.(docx?|wpsdoc)$/i.test(item.name)) openApp('wps-word', fileProps);
    else if (/^application\/x-(?:dasbos|pageos)-excel$/.test(m) || /\.(xlsx?|xls|wpsxls|csv)$/i.test(item.name)) openApp('wps-excel', fileProps);
    else if (m.startsWith('image/')) openApp('image-viewer', fileProps);
    else if (m.startsWith('audio/') || m.startsWith('video/')) openApp('media-player', fileProps);
    else if (isCodeFile(item.name)) openApp('vscode', fileProps);
    else openApp('notepad', fileProps);
  };

  const moveToTrash = async (item: FSMeta) => {
    await fsApi.move(item.uuid, TRASH_PATH, { setOriginalParent: true });
    refresh();
  };
  const restoreFromTrash = async (item: FSMeta) => {
    const target = item.originalParent && item.originalParent !== TRASH_PATH ? item.originalParent : '/Desktop';
    await fsApi.move(item.uuid, target, { clearOriginalParent: true });
    refresh();
  };
  const purgeItem = async (item: FSMeta) => {
    if (!(await modal.confirm(`永久删除「${item.name}」？此操作不可恢复。`, { title: '永久删除', danger: true, okText: '删除' }))) return;
    await fsApi.delete(item.uuid); refresh();
  };
  const emptyTrash = async () => {
    if (!(await modal.confirm('清空回收站？所有内容将被永久删除。', { title: '清空回收站', danger: true, okText: '清空' }))) return;
    for (const it of items) await fsApi.delete(it.uuid);
    refresh();
  };

  const handleItemRightClick = (e: React.MouseEvent, item: FSMeta) => {
    e.preventDefault();
    e.stopPropagation();
    setSelected(item.uuid);
    if (inTrash) {
      openMenu(e, [
        { label: '还原', icon: '↩️', onClick: () => restoreFromTrash(item) },
        { divider: true },
        { label: '永久删除', icon: '🗑️', danger: true, onClick: () => purgeItem(item) },
        { divider: true },
        { label: '属性', icon: 'ℹ️', onClick: () => modal.alert(`${item.name}\n原位置: ${item.originalParent ?? '未知'}`, { title: '属性' }) },
      ]);
      return;
    }
    openMenu(e, [
      { label: '打开', icon: '📂', onClick: () => openItem(item) },
      { divider: true },
      { label: '重命名', icon: '✏️', onClick: () => { setRenaming(item.uuid); setNewName(item.name); } },
      { label: '复制', icon: '📋', onClick: () => { desktopClipboard.set({ mode: 'copy', item }); setClipboard({ uuid: item.uuid, mode: 'copy' }); } },
      { label: '剪切', icon: '✂️', onClick: () => { desktopClipboard.set({ mode: 'cut', item }); setClipboard({ uuid: item.uuid, mode: 'cut' }); } },
      ...(item.type === 'directory' ? [{
        label: '粘贴到此文件夹', icon: '📥', disabled: !clipboard || !canPasteInto(itemPath(item)),
        onClick: () => pasteTo(itemPath(item)),
      }] : []),
      { divider: true },
      { label: '删除（移到回收站）', icon: '🗑️', danger: true, onClick: () => moveToTrash(item) },
      { divider: true },
      { label: '属性', icon: 'ℹ️',
        onClick: () => modal.alert(`名称: ${item.name}\n路径: ${item.parent}/${item.name}\n类型: ${item.type === 'directory' ? '文件夹' : item.mimeType}\n大小: ${(item.size / 1024).toFixed(1)} KB\n创建: ${new Date(item.createdAt).toLocaleString('zh-CN')}\n修改: ${new Date(item.modifiedAt).toLocaleString('zh-CN')}`, { title: '属性' }) },
    ]);
  };

  const handleBgRightClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isComputer) {
      openMenu(e, [
        { label: '刷新磁盘信息', icon: '🔄', onClick: refresh },
      ]);
      return;
    }
    if (inTrash) {
      openMenu(e, [
        { label: '清空回收站', icon: '🗑️', danger: true, disabled: items.length === 0, onClick: emptyTrash },
        { divider: true },
        { label: '刷新', icon: '🔄', onClick: refresh },
      ]);
      return;
    }
    openMenu(e, [
      { label: '新建文件夹', icon: appIcon('folder'), onClick: async () => { await fsApi.create(path, '新建文件夹', 'directory'); refresh(); } },
      { label: '新建文本文件', icon: '📄', onClick: async () => { await fsApi.create(path, '新建文本文档.txt', 'file', 'text/plain'); refresh(); } },
      { label: '粘贴', icon: '📋', disabled: !clipboard || !canPasteInto(path),
        onClick: () => pasteTo(path) },
      { divider: true },
      { label: '刷新', icon: '🔄', onClick: refresh },
    ]);
  };

  const commitRename = async (uuid: string) => {
    if (newName.trim() && newName !== items.find(i => i.uuid === uuid)?.name) {
      await fsApi.rename(uuid, newName.trim()); refresh();
    }
    setRenaming(null);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target;
      if (renaming || inTrash || isComputer || event.defaultPrevented || !window.getSelection()?.isCollapsed ||
        !(target instanceof Element) || target.closest('input, textarea, select, [contenteditable]') ||
        (!explorer.current?.contains(target) &&
          (target !== document.body || useWindowStore.getState().activeWindowId !== windowId))) return;
      const item = selected ? items.find((candidate) => candidate.uuid === selected) : null;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && item) {
        event.preventDefault();
        desktopClipboard.set({ mode: 'copy', item });
        setClipboard({ uuid: item.uuid, mode: 'copy' });
        addNotification({ title: '已复制', body: item.name, type: 'info', duration: 1600 });
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x' && item) {
        event.preventDefault();
        desktopClipboard.set({ mode: 'cut', item });
        setClipboard({ uuid: item.uuid, mode: 'cut' });
        addNotification({ title: '已剪切', body: item.name, type: 'info', duration: 1600 });
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        pasteTo(path);
      }
      if (event.key === 'F2' && item) {
        event.preventDefault();
        setRenaming(item.uuid);
        setNewName(item.name);
      }
      if (event.key === 'Delete' && item) {
        event.preventDefault();
        moveToTrash(item);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [addNotification, inTrash, isComputer, items, path, pasteTo, renaming, selected, windowId]);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    setDragOverFolder(null);
    if (inTrash || isComputer) return;
    const uuid = e.dataTransfer.getData('application/x-dasbos-uuid');
    if (uuid) { await moveUuidToPath(uuid, path); return; }
    const files = Array.from(e.dataTransfer.files);
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) { modal.alert(`${file.name} 超过 25MB 限制`); continue; }
      const reader = new FileReader();
      await new Promise<void>((resolve) => {
        reader.onload = async () => {
          await fsApi.upload(path, file.name, reader.result as string, file.type || 'application/octet-stream');
          resolve();
        };
        reader.readAsDataURL(file);
      });
    }
    refresh();
  }, [path, inTrash, isComputer, moveUuidToPath]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUploadClick = () => {
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) { modal.alert(`${file.name} 超过 25MB`); continue; }
        const reader = new FileReader();
        await new Promise<void>((res) => {
          reader.onload = async () => {
            await fsApi.upload(path, file.name, reader.result as string, file.type || 'application/octet-stream');
            res();
          };
          reader.readAsDataURL(file);
        });
      }
      refresh();
    };
    input.click();
  };

  const pathParts = isComputer ? [] : path.split('/').filter(Boolean);
  const renderComputerView = () => {
    const limitBytes = isAuthenticated ? kvStats?.limitBytes ?? KV_LIMIT_BYTES : storage?.quota ?? 0;
    const usedBytes = isAuthenticated ? kvStats?.usedBytes ?? 0 : storage?.usage ?? 0;
    const percent = Math.min(100, Math.round((limitBytes ? usedBytes / limitBytes : 0) * 1000) / 10);
    const groups = Object.entries(kvStats?.groups ?? {}).sort((a, b) => b[1].size - a[1].size);
    const keys = kvStats?.keys ?? [];
    return (
      <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div style={{ border: '1px solid var(--win-surface-stroke)', borderRadius: 8, padding: 14, background: 'var(--win-control-bg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <HardDrive size={22} color="#0078d4" />
              <div>
                <div style={{ fontWeight: 700 }}>{isAuthenticated ? 'KV 云盘' : '浏览器存储'}</div>
                <div style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>最大容量 {formatBytes(limitBytes)}</div>
              </div>
            </div>
            <div style={{ height: 8, borderRadius: 999, background: 'var(--win-surface-stroke)', overflow: 'hidden' }}>
              <div style={{ width: `${percent}%`, height: '100%', background: percent > 90 ? '#d13438' : '#0078d4' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 12, color: 'var(--win-text-secondary)' }}>
              <span>已用 {formatBytes(usedBytes)}</span>
              <span>{percent}%</span>
            </div>
          </div>
          <div style={{ border: '1px solid var(--win-surface-stroke)', borderRadius: 8, padding: 14, background: 'var(--win-control-bg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <Database size={22} color="#16a34a" />
              <div>
                <div style={{ fontWeight: 700 }}>{isAuthenticated ? 'KV 内容' : '本机模式'}</div>
                <div style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>{!isAuthenticated ? '文件保存在当前浏览器' : kvLoading ? '正在统计…' : `${kvStats?.keyCount ?? 0} 个键`}</div>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {!isAuthenticated ? <button onClick={openLogin} className="app-toolbar-btn">登录云端同步</button> : groups.length === 0 ? <span style={{ fontSize: 12, color: 'var(--win-text-secondary)' }}>暂无数据</span> : groups.map(([name, group]) => (
                <span key={name} style={{ border: '1px solid var(--win-surface-stroke)', borderRadius: 999, padding: '3px 8px', fontSize: 11, color: 'var(--win-text)', background: 'var(--win-control-bg)' }}>
                  {name} · {group.count} · {formatBytes(group.size)}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 10 }}>
          {ROOT_DIRS.filter((dir) => dir.path !== COMPUTER_PATH).map((dir) => (
            <button key={dir.path} onClick={() => navigate(dir.path)}
              style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--win-surface-stroke)', borderRadius: 8, background: 'var(--win-control-bg)', padding: 12, cursor: 'pointer', textAlign: 'left', color: 'var(--win-text)' }}>
              <span className="dasbos-file-icon" style={{ width: 24, height: 24 }}>{appIcon(dir.icon)}</span>
              <span style={{ fontWeight: 600 }}>{dir.label}</span>
            </button>
          ))}
        </div>

        {isAuthenticated && <div style={{ border: '1px solid var(--win-surface-stroke)', borderRadius: 8, background: 'var(--win-control-bg)', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 12, borderBottom: '1px solid #edf0f4' }}>
            <Database size={16} color="#0078d4" />
            <strong style={{ fontSize: 13 }}>KV 键管理</strong>
            <input value={kvPrefix} onChange={(event) => setKvPrefix(event.target.value)} placeholder="按前缀过滤，例如 fs:content:"
              style={{ flex: 1, minWidth: 180, padding: '5px 8px', border: '1px solid #d1d5db', borderRadius: 5, fontSize: 12 }} />
            <button className="app-toolbar-btn" onClick={() => loadKvStats(kvPrefix)} title="刷新 KV 统计"><RefreshCw size={13} />刷新</button>
          </div>
          <div style={{ maxHeight: 260, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead style={{ position: 'sticky', top: 0, background: 'var(--win-control-bg)', zIndex: 1 }}>
                <tr style={{ color: 'var(--win-text-secondary)', textAlign: 'left' }}>
                  <th style={{ padding: 8 }}>键</th><th style={{ padding: 8, width: 120 }}>分类</th><th style={{ padding: 8, width: 90 }}>大小</th><th style={{ padding: 8, width: 70 }}></th>
                </tr>
              </thead>
              <tbody>
                {keys.length === 0 && <tr><td colSpan={4} style={{ padding: 18, color: 'var(--win-text-secondary)', textAlign: 'center' }}>{kvLoading ? '统计中...' : '没有匹配的 KV 键'}</td></tr>}
                {keys.map((key) => (
                  <tr key={key.name} style={{ borderTop: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 8, fontFamily: 'Consolas, monospace', wordBreak: 'break-all' }}>{key.name}</td>
                    <td style={{ padding: 8, color: 'var(--win-text-secondary)' }}>{key.category}</td>
                    <td style={{ padding: 8 }}>{formatBytes(key.size)}</td>
                    <td style={{ padding: 8, textAlign: 'right' }}>
                      <button onClick={() => deleteKvKey(key.name)} title="删除 KV 键" style={{ border: 'none', background: 'transparent', color: 'var(--win-danger-text)', cursor: 'pointer' }}><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>}
      </div>
    );
  };

  return (
    <div ref={explorer} className="dasbos-explorer" style={{ display: 'flex', height: '100%' }}>
      <div className="dasbos-explorer-sidebar" style={{
        width: 180, flexShrink: 0, borderRight: '1px solid var(--win-surface-stroke)',
        padding: '8px 4px', overflowY: 'auto',
      }}>
        {ROOT_DIRS.map(({ path: p, label, icon }) => (
          <button key={p} onClick={() => navigate(p)}
            className={`fe-side-btn${path === p ? ' active' : ''}`}>
            <span className="dasbos-file-icon" style={{ width: 17, height: 17 }}>{appIcon(icon)}</span><span>{label}</span>
          </button>
        ))}
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onDragOver={(e) => { e.preventDefault(); if (!inTrash && !isComputer) setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}>
        <div className="dasbos-explorer-toolbar" style={{
          display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px',
          borderBottom: '1px solid var(--win-surface-stroke)',
        }}>
          <button onClick={goBack} aria-label="返回上一文件夹" disabled={histIdx === 0}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)', opacity: histIdx === 0 ? 0.3 : 1 }}>
            <ChevronLeft size={16} />
          </button>
          <button onClick={goForward} aria-label="前往下一文件夹" disabled={histIdx >= history.length - 1}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)', opacity: histIdx >= history.length - 1 ? 0.3 : 1 }}>
            <ChevronRight size={16} />
          </button>
          <button onClick={() => navigate(COMPUTER_PATH)} aria-label="打开本机磁盘"
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
            <Home size={16} />
          </button>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--win-text-secondary)' }}>
            <button className="explorer-crumb" onClick={() => navigate(COMPUTER_PATH)}>我的电脑</button>
            {pathParts.map((part, i) => {
              const p = '/' + pathParts.slice(0, i + 1).join('/');
              return (
                <React.Fragment key={i}>
                  <ChevronRight size={10} />
                  <button className="explorer-crumb" aria-current={i === pathParts.length - 1 ? 'location' : undefined}
                    onClick={() => navigate(p)}>{part}</button>
                </React.Fragment>
              );
            })}
          </div>
          {isComputer ? (
            <button onClick={() => loadKvStats(kvPrefix)}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'var(--win-control-bg)', cursor: 'pointer', color: 'var(--win-text)', fontSize: 12 }}>
              <RefreshCw size={13} />刷新磁盘
            </button>
          ) : inTrash ? (
            <>
              <button onClick={async () => {
                if (!items.length) return;
                if (!(await modal.confirm(`还原全部 ${items.length} 项到原位置？`, { title: '还原', okText: '还原' }))) return;
                for (const it of items) await restoreFromTrash(it);
              }} disabled={items.length === 0}
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid #2da44e', background: items.length ? '#2da44e' : 'var(--win-surface-2)', color: items.length ? 'white' : 'var(--win-text-secondary)', cursor: items.length ? 'pointer' : 'not-allowed', fontSize: 12 }}>
                <RotateCcw size={13} />还原全部
              </button>
              <button onClick={emptyTrash} disabled={items.length === 0}
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid #d13438', background: items.length ? '#d13438' : 'var(--win-surface-2)', color: items.length ? 'white' : 'var(--win-text-secondary)', cursor: items.length ? 'pointer' : 'not-allowed', fontSize: 12 }}>
                <Trash2 size={13} />清空回收站
              </button>
            </>
          ) : (
            <button onClick={handleUploadClick}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'var(--win-control-bg)', cursor: 'pointer', color: 'var(--win-text)', fontSize: 12 }}>
              <Upload size={13} />导入文件
            </button>
          )}
          {!isComputer && <button aria-label={viewMode === 'grid' ? '列表视图' : '图标视图'} onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
            {viewMode === 'grid' ? <List size={16} /> : <Grid size={16} />}
          </button>}
        </div>

        <div
          key={path}
          className="dasbos-file-area"
          style={{
            flex: 1, overflowY: 'auto', padding: 8, minHeight: 0,
            outline: dragOver ? '2px dashed #0078d4' : 'none',
          }}
          onContextMenu={handleBgRightClick}
          onClick={() => { setSelected(null); closeMenu(); }}
        >
          {isComputer ? renderComputerView() : !directory && failedPath === path ? (
            <button type="button" className="app-toolbar-btn" onClick={refresh}>读取失败，重试</button>
          ) : !directory ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 100, opacity: 0.5 }}>加载中...</div>
          ) : items.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100%', opacity: 0.4, gap: 8 }}>
              <span className="dasbos-file-icon" style={{ width: 44, height: 44 }}>{appIcon(inTrash ? 'recycle-bin' : 'folder')}</span>
              <span style={{ fontSize: 13 }}>{inTrash ? '回收站为空' : '此文件夹为空'}</span>
            </div>
          ) : viewMode === 'grid' ? (
            <div style={{ minHeight: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 90px)', alignContent: 'start', gap: 8 }}>
              {items.map(item => {
                const isImage = item.type === 'file' && item.mimeType.startsWith('image/');
                return (
                  <div key={item.uuid}
                    tabIndex={0}
                    aria-label={item.name}
                    onKeyDown={e => { if (e.target === e.currentTarget && e.key === 'Enter') handleItemDoubleClick(item); }}
                    draggable={!inTrash}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-dasbos-uuid', item.uuid);
                      e.dataTransfer.setData('application/x-dasbos-parent', item.parent);
                      e.dataTransfer.setData('application/x-dasbos-path', itemPath(item));
                    }}
                    onDragOver={(e) => { if (item.type === 'directory' && !inTrash) { e.preventDefault(); setDragOverFolder(item.uuid); } }}
                    onDragLeave={() => { if (dragOverFolder === item.uuid) setDragOverFolder(null); }}
                    onDrop={async (e) => {
                      if (item.type !== 'directory' || inTrash) return;
                      e.preventDefault(); e.stopPropagation();
                      setDragOverFolder(null);
                      const uuid = e.dataTransfer.getData('application/x-dasbos-uuid');
                      if (uuid && uuid !== item.uuid) await moveUuidToPath(uuid, itemPath(item));
                    }}
                    onClick={(e) => { e.stopPropagation(); handleItemClick(item); }}
                    onDoubleClick={() => handleItemDoubleClick(item)}
                    onContextMenu={(e) => handleItemRightClick(e, item)}
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                      padding: 6, borderRadius: 6, cursor: 'pointer',
                      background: dragOverFolder === item.uuid ? 'rgba(22,163,74,0.16)' : (selected === item.uuid ? 'rgba(0,120,212,0.18)' : 'transparent'),
                      border: dragOverFolder === item.uuid ? '1px dashed rgba(22,163,74,0.7)' : (selected === item.uuid ? '1px solid rgba(0,120,212,0.4)' : '1px solid transparent'),
                    }}>
                    <div className="explorer-grid-icon">
                      {isImage ? <ImageThumb meta={item} size={56} /> : <FileIcon file={item} size={56} />}
                    </div>
                    {renaming === item.uuid ? (
                      <input autoFocus value={newName} onChange={e => setNewName(e.target.value)}
                        onBlur={() => commitRename(item.uuid)} onKeyDown={e => { if (e.key === 'Enter') commitRename(item.uuid); if (e.key === 'Escape') setRenaming(null); }}
                        style={{ width: 80, fontSize: 12, textAlign: 'center' }} />
                    ) : (
                      <span className="explorer-grid-name" title={item.name}>{item.name}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ minHeight: '100%' }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead><tr style={{ borderBottom: '1px solid var(--win-surface-stroke)', textAlign: 'left', color: 'var(--win-text-secondary)' }}>
                <th style={{ padding: 6 }}>名称</th><th style={{ padding: 6 }}>大小</th><th style={{ padding: 6 }}>修改时间</th>
              </tr></thead>
              <tbody>
                {items.map(item => {
                  const isImage = item.type === 'file' && item.mimeType.startsWith('image/');
                  return (
                    <tr key={item.uuid}
                      tabIndex={0}
                      aria-label={item.name}
                      onKeyDown={e => { if (e.target === e.currentTarget && e.key === 'Enter') handleItemDoubleClick(item); }}
                      draggable={!inTrash}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('application/x-dasbos-uuid', item.uuid);
                        e.dataTransfer.setData('application/x-dasbos-parent', item.parent);
                        e.dataTransfer.setData('application/x-dasbos-path', itemPath(item));
                      }}
                      onDragOver={(e) => { if (item.type === 'directory' && !inTrash) { e.preventDefault(); setDragOverFolder(item.uuid); } }}
                      onDragLeave={() => { if (dragOverFolder === item.uuid) setDragOverFolder(null); }}
                      onDrop={async (e) => {
                        if (item.type !== 'directory' || inTrash) return;
                        e.preventDefault(); e.stopPropagation();
                        setDragOverFolder(null);
                        const uuid = e.dataTransfer.getData('application/x-dasbos-uuid');
                        if (uuid && uuid !== item.uuid) await moveUuidToPath(uuid, itemPath(item));
                      }}
                      onClick={() => handleItemClick(item)}
                      onDoubleClick={() => handleItemDoubleClick(item)}
                      onContextMenu={(e) => handleItemRightClick(e, item)}
                      style={{ background: dragOverFolder === item.uuid ? 'rgba(22,163,74,0.14)' : (selected === item.uuid ? 'rgba(0,120,212,0.12)' : 'transparent'), cursor: 'pointer', outline: dragOverFolder === item.uuid ? '1px dashed rgba(22,163,74,0.6)' : undefined }}>
                      <td style={{ padding: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                        {isImage ? <ImageThumb meta={item} size={24} /> : <FileIcon file={item} size={24} />}
                        <span>{item.name}</span>
                      </td>
                      <td style={{ padding: 6 }}>{item.type === 'file' ? `${(item.size / 1024).toFixed(1)} KB` : '—'}</td>
                      <td style={{ padding: 6, color: 'var(--win-text-secondary)' }}>{new Date(item.modifiedAt).toLocaleString('zh-CN')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          )}
        </div>

        {/* Trash hint bar */}
        {inTrash && items.length > 0 && (
          <div style={{ padding: '4px 12px', background: 'var(--win-warning-bg)', borderTop: '1px solid var(--win-surface-stroke)', fontSize: 11, color: 'var(--win-warning-text)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <RotateCcw size={12} />
            右键单击文件可还原至原位置或永久删除。
          </div>
        )}
      </div>
      {menu && <ContextMenu {...menu} onClose={closeMenu} />}
    </div>
  );
};
