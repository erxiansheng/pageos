import React, { useState, useEffect, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import type { FSMeta } from '@/types/fs.types';
import { fsApi } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import {
  ChevronRight, ChevronLeft, Home, Grid, List,
  Upload,
} from 'lucide-react';

const ROOT_DIRS = [
  { path: '/Desktop', label: '桌面', icon: '🖥️' },
  { path: '/Documents', label: '文档', icon: '📄' },
  { path: '/Pictures', label: '图片', icon: '🖼️' },
  { path: '/Music', label: '音乐', icon: '🎵' },
  { path: '/Videos', label: '视频', icon: '🎬' },
  { path: '/Downloads', label: '下载', icon: '📥' },
];

function getMimeIcon(meta: FSMeta) {
  if (meta.type === 'directory') return '📁';
  const m = meta.mimeType;
  if (m.startsWith('image/')) return '🖼️';
  if (m.startsWith('video/')) return '🎬';
  if (m.startsWith('audio/')) return '🎵';
  if (m === 'text/plain') return '📄';
  return '📎';
}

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
  const [clipboard, setClipboard] = useState<{ uuid: string; mode: 'copy' | 'cut' } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const { setDir, invalidate } = useFSStore();
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const openApp = useOpenApp();

  useEffect(() => { loadDir(path); }, [path]);

  const loadDir = async (p: string) => {
    setLoading(true);
    const data = await fsApi.list(p);
    setDir(p, data);
    setItems(data);
    setLoading(false);
  };

  const navigate = (newPath: string) => {
    const newHist = history.slice(0, histIdx + 1);
    newHist.push(newPath);
    setHistory(newHist);
    setHistIdx(newHist.length - 1);
    setPath(newPath);
    setSelected(null);
  };

  const goBack = () => {
    if (histIdx > 0) { setHistIdx(histIdx - 1); setPath(history[histIdx - 1]); setSelected(null); }
  };
  const goForward = () => {
    if (histIdx < history.length - 1) { setHistIdx(histIdx + 1); setPath(history[histIdx + 1]); setSelected(null); }
  };

  const openItem = async (item: FSMeta) => {
    if (item.type === 'directory') {
      navigate(`${item.parent === '/' ? '' : item.parent}/${item.name}`);
      return;
    }
    const content = await fsApi.read(item.uuid);
    const fileProps = { initialFile: { uuid: item.uuid, name: item.name, content: content ?? '', mimeType: item.mimeType } };
    const m = item.mimeType;
    if (m.startsWith('image/')) openApp('image-viewer', fileProps);
    else if (m.startsWith('audio/') || m.startsWith('video/')) openApp('media-player', fileProps);
    else openApp('notepad', fileProps);
  };

  const handleItemRightClick = (e: React.MouseEvent, item: FSMeta) => {
    e.stopPropagation();
    setSelected(item.uuid);
    openMenu(e, [
      { label: '打开', icon: '📂', onClick: () => openItem(item) },
      { divider: true },
      {
        label: '重命名', icon: '✏️', onClick: () => {
          setRenaming(item.uuid); setNewName(item.name);
        },
      },
      {
        label: '复制', icon: '📋', onClick: () => setClipboard({ uuid: item.uuid, mode: 'copy' }),
      },
      {
        label: '剪切', icon: '✂️', onClick: () => setClipboard({ uuid: item.uuid, mode: 'cut' }),
      },
      { divider: true },
      {
        label: '删除', icon: '🗑️', danger: true,
        onClick: async () => {
          await fsApi.delete(item.uuid);
          invalidate(path); loadDir(path);
        },
      },
      { divider: true },
      {
        label: '属性', icon: 'ℹ️', onClick: () => {
          alert(`名称: ${item.name}\n路径: ${item.parent}/${item.name}\n类型: ${item.type === 'directory' ? '文件夹' : item.mimeType}\n大小: ${(item.size / 1024).toFixed(1)} KB\n创建时间: ${new Date(item.createdAt).toLocaleString('zh-CN')}\n修改时间: ${new Date(item.modifiedAt).toLocaleString('zh-CN')}`);
        },
      },
    ]);
  };

  const handleBgRightClick = (e: React.MouseEvent) => {
    openMenu(e, [
      {
        label: '新建文件夹', icon: '📁',
        onClick: async () => {
          await fsApi.create(path, '新建文件夹', 'directory');
          invalidate(path); loadDir(path);
        },
      },
      {
        label: '新建文本文件', icon: '📄',
        onClick: async () => {
          await fsApi.create(path, '新建文本文档.txt', 'file', 'text/plain');
          invalidate(path); loadDir(path);
        },
      },
      {
        label: '粘贴', icon: '📋',
        disabled: !clipboard,
        onClick: async () => {
          if (!clipboard) return;
          await fsApi.copy(clipboard.uuid, path);
          if (clipboard.mode === 'cut') { await fsApi.delete(clipboard.uuid); setClipboard(null); }
          invalidate(path); loadDir(path);
        },
      },
      { divider: true },
      { label: '刷新', icon: '🔄', onClick: () => { invalidate(path); loadDir(path); } },
    ]);
  };

  const commitRename = async (uuid: string) => {
    if (newName.trim() && newName !== items.find(i => i.uuid === uuid)?.name) {
      await fsApi.rename(uuid, newName.trim());
      invalidate(path); loadDir(path);
    }
    setRenaming(null);
  };

  // File upload via drag & drop
  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    for (const file of files) {
      if (file.size > 25 * 1024 * 1024) { alert(`${file.name} 超过 25MB 限制`); continue; }
      const reader = new FileReader();
      await new Promise<void>((resolve) => {
        reader.onload = async () => {
          const content = reader.result as string;
          await fsApi.upload(path, file.name, content, file.type || 'application/octet-stream');
          resolve();
        };
        reader.readAsDataURL(file);
      });
    }
    invalidate(path); loadDir(path);
  }, [path]);

  const handleUploadClick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) { alert(`${file.name} 超过 25MB`); continue; }
        const reader = new FileReader();
        await new Promise<void>((res) => {
          reader.onload = async () => {
            await fsApi.upload(path, file.name, reader.result as string, file.type || 'application/octet-stream');
            res();
          };
          reader.readAsDataURL(file);
        });
      }
      invalidate(path); loadDir(path);
    };
    input.click();
  };

  const pathParts = path.split('/').filter(Boolean);

  return (
    <div style={{ display: 'flex', height: '100%', color: 'var(--win-text)' }}>
      {/* Sidebar */}
      <div style={{
        width: 180, flexShrink: 0, borderRight: '1px solid var(--win-surface-stroke)',
        padding: '8px 4px', overflowY: 'auto',
        background: 'rgba(0,0,0,0.03)',
      }}>
        {ROOT_DIRS.map(({ path: p, label, icon }) => (
          <button
            key={p}
            onClick={() => navigate(p)}
            style={{
              display: 'flex', alignItems: 'center', gap: 8,
              width: '100%', padding: '6px 12px', borderRadius: 6,
              background: path === p ? 'rgba(0,120,212,0.12)' : 'transparent',
              border: 'none', cursor: 'pointer',
              color: 'var(--win-text)', fontSize: 13, textAlign: 'left',
            }}
          >
            <span>{icon}</span>
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Main area */}
      <div
        style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        {/* Toolbar */}
        <div style={{
          display: 'flex', alignItems: 'center', gap: 4, padding: '6px 8px',
          borderBottom: '1px solid var(--win-surface-stroke)',
          background: 'rgba(0,0,0,0.02)',
        }}>
          <button onClick={goBack} disabled={histIdx === 0}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)', opacity: histIdx === 0 ? 0.3 : 1 }}>
            <ChevronLeft size={16} />
          </button>
          <button onClick={goForward} disabled={histIdx >= history.length - 1}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)', opacity: histIdx >= history.length - 1 ? 0.3 : 1 }}>
            <ChevronRight size={16} />
          </button>
          <button onClick={() => navigate('/')}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
            <Home size={16} />
          </button>

          {/* Breadcrumb */}
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--win-text-secondary)' }}>
            <span style={{ cursor: 'pointer' }} onClick={() => navigate('/')}>根目录</span>
            {pathParts.map((part, i) => {
              const p = '/' + pathParts.slice(0, i + 1).join('/');
              return (
                <React.Fragment key={i}>
                  <ChevronRight size={10} />
                  <span style={{ cursor: 'pointer', color: i === pathParts.length - 1 ? 'var(--win-text)' : undefined }}
                    onClick={() => navigate(p)}>{part}</span>
                </React.Fragment>
              );
            })}
          </div>

          {/* Upload */}
          <button onClick={handleUploadClick}
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'transparent', cursor: 'pointer', color: 'var(--win-text)', fontSize: 12 }}>
            <Upload size={13} />上传
          </button>

          <button onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
            style={{ padding: 4, background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text)' }}>
            {viewMode === 'grid' ? <List size={16} /> : <Grid size={16} />}
          </button>
        </div>

        {/* File area */}
        <div
          style={{
            flex: 1, overflowY: 'auto', padding: 8,
            outline: dragOver ? '2px dashed var(--win-accent)' : 'none',
            background: dragOver ? 'rgba(0,120,212,0.05)' : undefined,
          }}
          onContextMenu={handleBgRightClick}
          onClick={() => { setSelected(null); closeMenu(); }}
        >
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 100, opacity: 0.5 }}>
              加载中...
            </div>
          ) : items.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 150, opacity: 0.4, gap: 8 }}>
              <span style={{ fontSize: 40 }}>📂</span>
              <span style={{ fontSize: 13 }}>此文件夹为空</span>
              {dragOver && <span style={{ fontSize: 12, color: 'var(--win-accent)' }}>松开以上传文件</span>}
            </div>
          ) : viewMode === 'grid' ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignContent: 'flex-start' }}>
              {items.map((item) => (
                <div
                  key={item.uuid}
                  className={`file-icon-item${selected === item.uuid ? ' selected' : ''}`}
                  onClick={(e) => { e.stopPropagation(); setSelected(item.uuid); }}
                  onDoubleClick={() => openItem(item)}
                  onContextMenu={(e) => handleItemRightClick(e, item)}
                >
                  <span style={{ fontSize: 32 }}>{getMimeIcon(item)}</span>
                  {renaming === item.uuid ? (
                    <input
                      autoFocus value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      onBlur={() => commitRename(item.uuid)}
                      onKeyDown={(e) => { if (e.key === 'Enter') commitRename(item.uuid); if (e.key === 'Escape') setRenaming(null); }}
                      style={{ width: 80, fontSize: 11, textAlign: 'center', background: 'transparent', border: '1px solid var(--win-accent)', borderRadius: 2, color: 'var(--win-text)', outline: 'none' }}
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <span style={{ fontSize: 11, lineHeight: '14px', textAlign: 'center', wordBreak: 'break-all' }}>
                      {item.name.length > 14 ? item.name.slice(0, 14) + '…' : item.name}
                    </span>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--win-surface-stroke)', color: 'var(--win-text-secondary)' }}>
                  <th style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 500 }}>名称</th>
                  <th style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 500 }}>类型</th>
                  <th style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 500 }}>大小</th>
                  <th style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 500 }}>修改时间</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr
                    key={item.uuid}
                    className={`file-list-item${selected === item.uuid ? ' selected' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => { e.stopPropagation(); setSelected(item.uuid); }}
                    onDoubleClick={() => openItem(item)}
                    onContextMenu={(e) => handleItemRightClick(e, item)}
                  >
                    <td style={{ padding: '4px 8px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span>{getMimeIcon(item)}</span>
                      {renaming === item.uuid ? (
                        <input autoFocus value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          onBlur={() => commitRename(item.uuid)}
                          onKeyDown={(e) => { if (e.key === 'Enter') commitRename(item.uuid); if (e.key === 'Escape') setRenaming(null); }}
                          style={{ fontSize: 13, background: 'transparent', border: '1px solid var(--win-accent)', borderRadius: 2, color: 'var(--win-text)', outline: 'none', padding: '1px 4px' }}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ) : item.name}
                    </td>
                    <td style={{ padding: '4px 8px', color: 'var(--win-text-secondary)' }}>
                      {item.type === 'directory' ? '文件夹' : item.mimeType}
                    </td>
                    <td style={{ padding: '4px 8px', color: 'var(--win-text-secondary)' }}>
                      {item.type === 'directory' ? '-' : `${(item.size / 1024).toFixed(1)} KB`}
                    </td>
                    <td style={{ padding: '4px 8px', color: 'var(--win-text-secondary)' }}>
                      {new Date(item.modifiedAt).toLocaleString('zh-CN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Status bar */}
        <div style={{
          padding: '4px 12px', borderTop: '1px solid var(--win-surface-stroke)',
          fontSize: 11, color: 'var(--win-text-secondary)',
          background: 'rgba(0,0,0,0.02)',
        }}>
          {items.length} 项 {selected && '| 已选择 1 项'}
          {dragOver && ' | 拖放文件以上传'}
        </div>
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </div>
  );
};
