import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { AppProps } from '@/types/app.types';
import type { FSMeta } from '@/types/fs.types';
import { fsApi } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import { fsBus } from '@/lib/fsBus';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { modal } from '@/components/Modal/Modal';
import { desktopClipboard } from '@/lib/desktopClipboard';
import { useSystemStore } from '@/store/system.store';
import {
  ChevronRight, ChevronLeft, Home, Grid, List, Upload, Trash2, RotateCcw,
} from 'lucide-react';

const ROOT_DIRS = [
  { path: '/Desktop', label: '桌面', icon: '🖥️' },
  { path: '/Documents', label: '文档', icon: '📄' },
  { path: '/Pictures', label: '图片', icon: '🖼️' },
  { path: '/Music', label: '音乐', icon: '🎵' },
  { path: '/Videos', label: '视频', icon: '🎬' },
  { path: '/Downloads', label: '下载', icon: '📥' },
  { path: '/Recycle Bin', label: '回收站', icon: '🗑️' },
];

const TRASH_PATH = '/Recycle Bin';

function getMimeIcon(meta: FSMeta) {
  if (meta.type === 'directory') return '📁';
  const m = meta.mimeType;
  if (m === 'application/x-pageos-word' || /\.(docx?|wpsdoc)$/i.test(meta.name)) return '📝';
  if (m === 'application/x-pageos-excel' || /\.(xlsx?|xls|wpsxls|csv)$/i.test(meta.name)) return '📊';
  if (m.startsWith('image/')) return '🖼️';
  if (m.startsWith('video/')) return '🎬';
  if (m.startsWith('audio/')) return '🎵';
  if (m === 'text/plain') return '📄';
  return '📎';
}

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
  if (!src) return <div style={{ width: size, height: size, background: '#eee', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.4 }}>🖼️</div>;
  return <img src={src} alt={meta.name} style={{ width: size, height: size, objectFit: 'cover', borderRadius: 4, background: '#f5f5f5' }} />;
};

export const FileExplorer: React.FC<AppProps> = ({ initialPath }) => {
  const [path, setPath] = useState<string>((initialPath as string) ?? '/Desktop');
  const [history, setHistory] = useState<string[]>(['/Desktop']);
  const [histIdx, setHistIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [items, setItems] = useState<FSMeta[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [clipboard, setClipboard] = useState<{ uuid: string; mode: 'copy' | 'cut' } | null>(() => {
    const e = desktopClipboard.get();
    return e ? { uuid: e.item.uuid, mode: e.mode } : null;
  });
  const [dragOver, setDragOver] = useState(false);
  const { setDir, invalidate } = useFSStore();
  const addNotification = useSystemStore((s) => s.addNotification);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const openApp = useOpenApp();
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
    setLoading(true);
    const data = await fsApi.list(p);
    setDir(p, data);
    setItems(data);
    setLoading(false);
  }, [setDir]);

  useEffect(() => { loadDir(path); }, [path, loadDir]);

  // React to background sync / cross-app fs mutations.
  useEffect(() => fsBus.on((p) => { if (p === path || p === '*') loadDir(path); }), [path, loadDir]);
  useEffect(() => desktopClipboard.subscribe((e) => {
    setClipboard(e ? { uuid: e.item.uuid, mode: e.mode } : null);
  }), []);

  const navigate = (newPath: string) => {
    const newHist = history.slice(0, histIdx + 1);
    newHist.push(newPath);
    setHistory(newHist); setHistIdx(newHist.length - 1);
    setPath(newPath); setSelected(null);
  };

  const goBack = () => { if (histIdx > 0) { setHistIdx(histIdx - 1); setPath(history[histIdx - 1]); setSelected(null); } };
  const goForward = () => { if (histIdx < history.length - 1) { setHistIdx(histIdx + 1); setPath(history[histIdx + 1]); setSelected(null); } };

  const refresh = () => { invalidate(path); loadDir(path); };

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

  const openItem = async (item: FSMeta) => {
    if (item.type === 'directory') {
      navigate(`${item.parent === '/' ? '' : item.parent}/${item.name}`);
      return;
    }
    const content = await fsApi.read(item.uuid);
    const fileProps = { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType: item.mimeType } };
    const m = item.mimeType;
    if (m === 'application/x-pageos-word' || /\.(docx?|wpsdoc)$/i.test(item.name)) openApp('wps-word', fileProps);
    else if (m === 'application/x-pageos-excel' || /\.(xlsx?|xls|wpsxls|csv)$/i.test(item.name)) openApp('wps-excel', fileProps);
    else if (m.startsWith('image/')) openApp('image-viewer', fileProps);
    else if (m.startsWith('audio/') || m.startsWith('video/')) openApp('media-player', fileProps);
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
    if (inTrash) {
      openMenu(e, [
        { label: '清空回收站', icon: '🗑️', danger: true, disabled: items.length === 0, onClick: emptyTrash },
        { divider: true },
        { label: '刷新', icon: '🔄', onClick: refresh },
      ]);
      return;
    }
    openMenu(e, [
      { label: '新建文件夹', icon: '📁', onClick: async () => { await fsApi.create(path, '新建文件夹', 'directory'); refresh(); } },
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
      if (renaming || inTrash) return;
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
  }, [addNotification, inTrash, items, path, pasteTo, renaming, selected]);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    if (inTrash) return;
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
  }, [path, inTrash]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const pathParts = path.split('/').filter(Boolean);

  return (
    <div style={{ display: 'flex', height: '100%', color: '#222', background: '#fff' }}>
      {/* Sidebar (opaque) */}
      <div style={{
        width: 180, flexShrink: 0, borderRight: '1px solid #e0e0e0',
        padding: '8px 4px', overflowY: 'auto', background: '#f4f5f7',
      }}>
        {ROOT_DIRS.map(({ path: p, label, icon }) => (
          <button key={p} onClick={() => navigate(p)}
            className={`fe-side-btn${path === p ? ' active' : ''}`}>
            <span>{icon}</span><span>{label}</span>
          </button>
        ))}
      </div>

      {/* Main area (opaque) */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#ffffff' }}
        onDragOver={(e) => { e.preventDefault(); if (!inTrash) setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}>
        {/* Toolbar */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px',
          borderBottom: '1px solid #e0e0e0', background: '#fafafa',
        }}>
          <button onClick={goBack} disabled={histIdx === 0}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: '#222', opacity: histIdx === 0 ? 0.3 : 1 }}>
            <ChevronLeft size={16} />
          </button>
          <button onClick={goForward} disabled={histIdx >= history.length - 1}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: '#222', opacity: histIdx >= history.length - 1 ? 0.3 : 1 }}>
            <ChevronRight size={16} />
          </button>
          <button onClick={() => navigate('/')}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: '#222' }}>
            <Home size={16} />
          </button>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#555' }}>
            <span style={{ cursor: 'pointer' }} onClick={() => navigate('/')}>根目录</span>
            {pathParts.map((part, i) => {
              const p = '/' + pathParts.slice(0, i + 1).join('/');
              return (
                <React.Fragment key={i}>
                  <ChevronRight size={10} />
                  <span style={{ cursor: 'pointer', color: i === pathParts.length - 1 ? '#000' : undefined }}
                    onClick={() => navigate(p)}>{part}</span>
                </React.Fragment>
              );
            })}
          </div>
          {inTrash ? (
            <>
              <button onClick={async () => {
                if (!items.length) return;
                if (!(await modal.confirm(`还原全部 ${items.length} 项到原位置？`, { title: '还原', okText: '还原' }))) return;
                for (const it of items) await restoreFromTrash(it);
              }} disabled={items.length === 0}
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid #2da44e', background: items.length ? '#2da44e' : '#eee', color: items.length ? 'white' : '#999', cursor: items.length ? 'pointer' : 'not-allowed', fontSize: 12 }}>
                <RotateCcw size={13} />还原全部
              </button>
              <button onClick={emptyTrash} disabled={items.length === 0}
                style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid #d13438', background: items.length ? '#d13438' : '#eee', color: items.length ? 'white' : '#999', cursor: items.length ? 'pointer' : 'not-allowed', fontSize: 12 }}>
                <Trash2 size={13} />清空回收站
              </button>
            </>
          ) : (
            <button onClick={handleUploadClick}
              style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid #ccc', background: 'white', cursor: 'pointer', color: '#222', fontSize: 12 }}>
              <Upload size={13} />上传
            </button>
          )}
          <button onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: '#222' }}>
            {viewMode === 'grid' ? <List size={16} /> : <Grid size={16} />}
          </button>
        </div>

        {/* File area (opaque white background) */}
        <div
          style={{
            flex: 1, overflowY: 'auto', padding: 8, background: '#ffffff',
            outline: dragOver ? '2px dashed #0078d4' : 'none',
          }}
          onContextMenu={handleBgRightClick}
          onClick={() => { setSelected(null); closeMenu(); }}
        >
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 100, opacity: 0.5 }}>加载中...</div>
          ) : items.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 150, opacity: 0.4, gap: 8 }}>
              <span style={{ fontSize: 40 }}>{inTrash ? '🗑️' : '📂'}</span>
              <span style={{ fontSize: 13 }}>{inTrash ? '回收站为空' : '此文件夹为空'}</span>
            </div>
          ) : viewMode === 'grid' ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 90px)', gap: 8 }}>
              {items.map(item => {
                const isImage = item.type === 'file' && item.mimeType.startsWith('image/');
                return (
                  <div key={item.uuid}
                    onClick={(e) => { e.stopPropagation(); handleItemClick(item); }}
                    onDoubleClick={() => handleItemDoubleClick(item)}
                    onContextMenu={(e) => handleItemRightClick(e, item)}
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                      padding: 6, borderRadius: 6, cursor: 'pointer',
                      background: selected === item.uuid ? 'rgba(0,120,212,0.18)' : 'transparent',
                      border: selected === item.uuid ? '1px solid rgba(0,120,212,0.4)' : '1px solid transparent',
                    }}>
                    {isImage
                      ? <ImageThumb meta={item} size={56} />
                      : <span style={{ fontSize: 40 }}>{getMimeIcon(item)}</span>}
                    {renaming === item.uuid ? (
                      <input autoFocus value={newName} onChange={e => setNewName(e.target.value)}
                        onBlur={() => commitRename(item.uuid)} onKeyDown={e => { if (e.key === 'Enter') commitRename(item.uuid); if (e.key === 'Escape') setRenaming(null); }}
                        style={{ width: 80, fontSize: 12, textAlign: 'center' }} />
                    ) : (
                      <span style={{ fontSize: 11, textAlign: 'center', wordBreak: 'break-all', maxWidth: 80, lineHeight: 1.2 }}>{item.name}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead><tr style={{ borderBottom: '1px solid #eee', textAlign: 'left', color: '#666' }}>
                <th style={{ padding: 6 }}>名称</th><th style={{ padding: 6 }}>大小</th><th style={{ padding: 6 }}>修改时间</th>
              </tr></thead>
              <tbody>
                {items.map(item => {
                  const isImage = item.type === 'file' && item.mimeType.startsWith('image/');
                  return (
                    <tr key={item.uuid}
                      onClick={() => handleItemClick(item)}
                      onDoubleClick={() => handleItemDoubleClick(item)}
                      onContextMenu={(e) => handleItemRightClick(e, item)}
                      style={{ background: selected === item.uuid ? 'rgba(0,120,212,0.12)' : 'transparent', cursor: 'pointer' }}>
                      <td style={{ padding: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                        {isImage ? <ImageThumb meta={item} size={24} /> : <span>{getMimeIcon(item)}</span>}
                        <span>{item.name}</span>
                      </td>
                      <td style={{ padding: 6 }}>{item.type === 'file' ? `${(item.size / 1024).toFixed(1)} KB` : '—'}</td>
                      <td style={{ padding: 6, color: '#888' }}>{new Date(item.modifiedAt).toLocaleString('zh-CN')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Trash hint bar */}
        {inTrash && items.length > 0 && (
          <div style={{ padding: '4px 12px', background: '#fff8e1', borderTop: '1px solid #ffe082', fontSize: 11, color: '#7a5a00', display: 'flex', alignItems: 'center', gap: 6 }}>
            <RotateCcw size={12} />
            右键单击文件可还原至原位置或永久删除。
          </div>
        )}
      </div>
      {menu && <ContextMenu {...menu} onClose={closeMenu} />}
    </div>
  );
};
