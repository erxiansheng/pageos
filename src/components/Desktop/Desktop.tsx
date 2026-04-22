import React, { useState, useEffect } from 'react';
import { useSystemStore } from '@/store/system.store';
import { useContextMenu } from '@/hooks/useContextMenu';
import { useOpenApp } from '@/hooks/useOpenApp';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { DesktopIcon } from './DesktopIcon';
import { fsApi } from '@/api/fs.api';
import { useFSStore } from '@/store/fs.store';
import type { FSMeta } from '@/types/fs.types';

const WALLPAPERS: Record<string, string> = {
  default: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 40%, #0a3d6b 100%)',
  sunset: 'linear-gradient(135deg, #f093fb 0%, #f5576c 50%, #fda085 100%)',
  forest: 'linear-gradient(135deg, #134e5e 0%, #71b280 100%)',
  ocean: 'linear-gradient(135deg, #2980b9 0%, #6dd5fa 50%, #fff 100%)',
  night: 'linear-gradient(135deg, #000428 0%, #004e92 100%)',
  aurora: 'linear-gradient(135deg, #00c9ff 0%, #92fe9d 100%)',
};

export const Desktop: React.FC = () => {
  const { settings } = useSystemStore();
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const openApp = useOpenApp();
  const { cache, setDir, invalidate } = useFSStore();
  const [items, setItems] = useState<FSMeta[]>([]);

  const bg = WALLPAPERS[settings.wallpaper] ?? WALLPAPERS.default;

  useEffect(() => {
    loadDesktop();
  }, []);

  useEffect(() => {
    if (cache['/Desktop']) setItems(cache['/Desktop']);
  }, [cache]);

  const loadDesktop = async () => {
    const data = await fsApi.list('/Desktop');
    setDir('/Desktop', data);
    setItems(data);
  };

  const handleDesktopRightClick = (e: React.MouseEvent) => {
    openMenu(e, [
      {
        label: '新建文件夹',
        icon: '📁',
        onClick: async () => {
          await fsApi.create('/Desktop', '新建文件夹', 'directory');
          invalidate('/Desktop');
          loadDesktop();
        },
      },
      {
        label: '新建文本文件',
        icon: '📄',
        onClick: async () => {
          await fsApi.create('/Desktop', '新建文本文档.txt', 'file', 'text/plain');
          invalidate('/Desktop');
          loadDesktop();
        },
      },
      { divider: true },
      { label: '刷新', icon: '🔄', onClick: () => { invalidate('/Desktop'); loadDesktop(); } },
      { divider: true },
      { label: '显示设置', icon: '⚙️', onClick: () => openApp('settings') },
    ]);
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, bottom: 48,
        background: bg,
        overflow: 'hidden',
      }}
      onContextMenu={handleDesktopRightClick}
      onClick={closeMenu}
    >
      {/* Desktop icons grid */}
      <div style={{
        position: 'absolute', top: 16, left: 16,
        display: 'flex', flexDirection: 'column', flexWrap: 'wrap',
        gap: 4, maxHeight: 'calc(100% - 40px)',
        alignContent: 'flex-start',
      }}>
        {/* Built-in icons */}
        <DesktopIcon icon="💻" label="我的电脑" onOpen={() => openApp('file-explorer')} />
        <DesktopIcon icon="🤖" label="AI 助手" onOpen={() => openApp('ai-chat')} />
        <DesktopIcon icon="⚙️" label="设置" onOpen={() => openApp('settings')} />
        <DesktopIcon icon="🗝️" label="回收站" onOpen={() => openApp('file-explorer', { initialPath: '/Recycle Bin' })} />

        {/* Dynamic desktop files */}
        {items.map((item) => (
          <DesktopFileIcon key={item.uuid} item={item} onRefresh={loadDesktop} />
        ))}
      </div>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />
      )}
    </div>
  );
};

const DesktopFileIcon: React.FC<{ item: FSMeta; onRefresh: () => void }> = ({ item, onRefresh }) => {
  const openApp = useOpenApp();
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();
  const { invalidate } = useFSStore();
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(item.name);

  const getEmoji = () => {
    if (item.type === 'directory') return '📁';
    if (item.mimeType === 'application/x-pageos-shortcut' || item.name.endsWith('.lnk')) return '🔗';
    if (item.mimeType.startsWith('image/')) return '🖼️';
    if (item.mimeType.startsWith('video/')) return '🎬';
    if (item.mimeType.startsWith('audio/')) return '🎵';
    if (item.mimeType === 'text/plain') return '📄';
    return '📎';
  };

  const handleOpen = async () => {
    if (item.type === 'directory') {
      openApp('file-explorer', { initialPath: `${item.parent}/${item.name}` });
      return;
    }
    const mimeType = item.mimeType;
    // PageOS shortcut: read JSON, open referenced app
    if (mimeType === 'application/x-pageos-shortcut' || item.name.endsWith('.lnk')) {
      const content = await fsApi.read(item.uuid);
      try {
        const sc = JSON.parse(content ?? '{}');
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
    e.stopPropagation();
    openMenu(e, [
      { label: '打开', icon: '📂', onClick: handleOpen },
      { divider: true },
      { label: '重命名', icon: '✏️', onClick: () => setRenaming(true) },
      {
        label: '删除', icon: '🗑️', danger: true,
        onClick: async () => {
          await fsApi.delete(item.uuid);
          invalidate('/Desktop');
          onRefresh();
        },
      },
    ]);
  };

  const commitRename = async () => {
    if (newName.trim() && newName !== item.name) {
      await fsApi.rename(item.uuid, newName.trim());
      invalidate('/Desktop');
      onRefresh();
    }
    setRenaming(false);
  };

  return (
    <>
      <div
        className="desktop-icon"
        onDoubleClick={handleOpen}
        onContextMenu={handleRightClick}
        onClick={(e) => e.stopPropagation()}
      >
        <span style={{ fontSize: 32 }}>{getEmoji()}</span>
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
          <span style={{ fontSize: 11, lineHeight: '14px', wordBreak: 'break-all', textAlign: 'center' }}>
            {item.name.length > 12 ? item.name.slice(0, 12) + '…' : item.name}
          </span>
        )}
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </>
  );
};
