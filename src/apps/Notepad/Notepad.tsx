import React, { useState, useEffect } from 'react';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';
import { useWindowStore } from '@/store/window.store';
import { modal } from '@/components/Modal/Modal';
import { contentToArrayBuffer } from '@/lib/officeFiles';
import { fsBus } from '@/lib/fsBus';
import { useSystemStore } from '@/store/system.store';

export const Notepad: React.FC<AppProps> = ({ windowId, initialFile }) => {
  const [content, setContent] = useState<string>(initialFile?.content.startsWith('data:') ? '' : initialFile?.content ?? '');
  const [fileMeta, setFileMeta] = useState(initialFile ?? null);
  const [modified, setModified] = useState(false);
  const [saving, setSaving] = useState(false);
  const setTitle = useWindowStore((s) => s.setWindowTitle);

  useEffect(() => {
    if (!initialFile?.content.startsWith('data:')) return;
    let active = true;
    void contentToArrayBuffer(initialFile.content).then(buffer => {
      if (active) setContent(new TextDecoder().decode(buffer));
    });
    return () => { active = false; };
  }, [initialFile]);

  // Reflect filename in window title when opened with an initial file
  useEffect(() => {
    if (initialFile?.name) {
      setTitle(windowId, `${initialFile.name} - 记事本`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChange = (val?: string) => {
    setContent(val ?? '');
    if (!modified) {
      setModified(true);
      setTitle(windowId, `${fileMeta?.name ?? '无标题'} • 记事本`);
    }
  };

  const save = async (saveAs = false) => {
    setSaving(true);
    try {
      if (!fileMeta?.uuid || saveAs) {
        const name = await modal.prompt('输入文件名称', fileMeta?.name ?? '新文件.txt', { title: '另存为' });
        if (!name) return;
        const meta = await fsApi.upload('/Desktop', name, content, 'text/plain');
        if (!meta) throw new Error('无法创建文件');
        setFileMeta({ uuid: meta.uuid, name: meta.name, content, mimeType: meta.mimeType });
        setTitle(windowId, `${meta.name} - 记事本`);
      } else {
        if (!(await fsApi.write(fileMeta.uuid, content))) throw new Error('找不到文件');
        setTitle(windowId, `${fileMeta.name} - 记事本`);
      }
      fsBus.emit('*');
      setModified(false);
    } catch {
      useSystemStore.getState().addNotification({ title: '本机保存失败', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [content, fileMeta]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Menu bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px',
        borderBottom: '1px solid var(--win-surface-stroke)',
        background: 'rgba(0,0,0,0.02)', flexShrink: 0,
      }}>
        <button onClick={() => void save()} disabled={saving} className={`app-toolbar-btn${modified ? ' primary' : ''}`}>
          {saving ? '保存中...' : `保存 (Ctrl+S)`}
        </button>
        <button onClick={() => void save(true)} className="app-toolbar-btn" disabled={saving}>
          另存为
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>
          {content.length} 字符 | {content.split('\n').length} 行
        </span>
      </div>

      <div style={{ flex: 1, overflow: 'hidden' }}>
        <textarea
          aria-label="记事本文本"
          value={content}
          onChange={event => handleChange(event.target.value)}
          spellCheck={false}
          style={{ width: '100%', height: '100%', resize: 'none', border: 0, borderRadius: 0,
            padding: 12, font: '14px/1.5 monospace', background: 'var(--win-surface)', color: 'var(--win-text)' }}
        />
      </div>
    </div>
  );
};
