import React, { useState, useEffect } from 'react';
import type { AppProps } from '@/types/app.types';
import Editor from '@monaco-editor/react';
import { fsApi } from '@/api/fs.api';
import { useWindowStore } from '@/store/window.store';
import { modal } from '@/components/Modal/Modal';

export const Notepad: React.FC<AppProps> = ({ windowId, initialFile }) => {
  const [content, setContent] = useState<string>(initialFile?.content ?? '');
  const [fileMeta, setFileMeta] = useState(initialFile ?? null);
  const [modified, setModified] = useState(false);
  const [saving, setSaving] = useState(false);
  const setTitle = useWindowStore((s) => s.setWindowTitle);

  // Reflect filename in window title when opened with an initial file
  useEffect(() => {
    if (initialFile?.name) {
      setTitle(windowId, `${initialFile.name} - 记事本`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getLang = (name?: string, mime?: string) => {
    if (!name && !mime) return 'plaintext';
    const ext = name?.split('.').pop()?.toLowerCase() ?? '';
    if (ext === 'js' || ext === 'mjs') return 'javascript';
    if (ext === 'ts' || ext === 'tsx') return 'typescript';
    if (ext === 'jsx') return 'javascript';
    if (ext === 'json') return 'json';
    if (ext === 'html' || ext === 'htm') return 'html';
    if (ext === 'css') return 'css';
    if (ext === 'md') return 'markdown';
    if (ext === 'py') return 'python';
    if (ext === 'sh') return 'shell';
    if (ext === 'xml') return 'xml';
    if (ext === 'yaml' || ext === 'yml') return 'yaml';
    if (mime === 'application/json') return 'json';
    return 'plaintext';
  };

  const handleChange = (val?: string) => {
    setContent(val ?? '');
    if (!modified) {
      setModified(true);
      setTitle(windowId, `${fileMeta?.name ?? '无标题'} • 记事本`);
    }
  };

  const save = async () => {
    if (!fileMeta?.uuid) {
      // New file - prompt name
      const name = await modal.prompt('输入文件名称：', fileMeta?.name ?? '新文件.txt', { title: '另存为' });
      if (!name) return;
      setSaving(true);
      const meta = await fsApi.create('/Desktop', name, 'file', 'text/plain');
      if (meta) {
        await fsApi.write(meta.uuid, content);
        setFileMeta({ uuid: meta.uuid, name: meta.name, content, mimeType: meta.mimeType });
        setTitle(windowId, `${meta.name} - 记事本`);
      }
    } else {
      setSaving(true);
      await fsApi.write(fileMeta.uuid, content);
      setTitle(windowId, `${fileMeta.name} - 记事本`);
    }
    setModified(false);
    setSaving(false);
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

  const lang = getLang(fileMeta?.name, fileMeta?.mimeType);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Menu bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px',
        borderBottom: '1px solid var(--win-surface-stroke)',
        background: 'rgba(0,0,0,0.02)', flexShrink: 0,
      }}>
        <button onClick={save}
          style={{ padding: '2px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: modified ? 'var(--win-accent)' : 'transparent', color: modified ? 'white' : 'var(--win-text)', cursor: 'pointer', fontSize: 12 }}>
          {saving ? '保存中...' : `保存 (Ctrl+S)`}
        </button>
        <button onClick={async () => {
          const name = await modal.prompt('输入文件名称：', fileMeta?.name ?? '未命名.txt', { title: '另存为' });
          if (!name) return;
          const meta = await fsApi.create('/Desktop', name, 'file', 'text/plain');
          if (meta) { await fsApi.write(meta.uuid, content); setFileMeta({ uuid: meta.uuid, name, content, mimeType: 'text/plain' }); setTitle(windowId, `${name} - 记事本`); setModified(false); }
        }}
          style={{ padding: '2px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'transparent', color: 'var(--win-text)', cursor: 'pointer', fontSize: 12 }}>
          另存为
        </button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>
          {lang} | {content.length} 字符 | {content.split('\n').length} 行
        </span>
      </div>

      <div style={{ flex: 1, overflow: 'hidden' }}>
        <Editor
          value={content}
          onChange={handleChange}
          language={lang}
          theme="vs"
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            lineNumbers: 'on',
            wordWrap: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
          }}
        />
      </div>
    </div>
  );
};
