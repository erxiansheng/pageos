import React, { useEffect, useRef, useState, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';
import { modal } from '@/components/Modal/Modal';
import { useSystemStore } from '@/store/system.store';
import {
  Bold, Italic, Underline, Strikethrough, AlignLeft, AlignCenter, AlignRight,
  List, ListOrdered, Save, FilePlus, Undo2, Redo2, Type,
} from 'lucide-react';

const FONT_SIZES = ['12', '14', '16', '18', '20', '24', '28', '32', '40'];
const FONT_FAMILIES = ['默认', 'SimSun', 'KaiTi', 'Microsoft YaHei', 'Arial', 'Times New Roman', 'Courier New'];

export const WpsWord: React.FC<AppProps> = ({ initialFile }) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [fileMeta, setFileMeta] = useState<{ uuid: string; name: string } | null>(
    initialFile ? { uuid: initialFile.uuid, name: initialFile.name } : null,
  );
  const [modified, setModified] = useState(false);
  const [color, setColor] = useState('#222222');
  const [fontSize, setFontSize] = useState('16');
  const [fontFamily, setFontFamily] = useState('默认');
  const addNotification = useSystemStore((s) => s.addNotification);

  // Load initial content
  useEffect(() => {
    if (!editorRef.current) return;
    if (initialFile?.content) {
      // If content looks like HTML, drop it in raw; otherwise wrap as <p>
      const c = initialFile.content;
      if (/<\w+[^>]*>/.test(c)) {
        editorRef.current.innerHTML = c;
      } else {
        editorRef.current.innerText = c;
      }
    } else {
      editorRef.current.innerHTML = '<p>开始撰写你的文档…</p>';
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const exec = useCallback((cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    setModified(true);
    editorRef.current?.focus();
  }, []);

  const save = async () => {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    if (!fileMeta) {
      const name = await modal.prompt('保存为：', '新建文档.wpsdoc', { title: '保存文档' });
      if (!name) return;
      const meta = await fsApi.create('/Documents', name, 'file', 'application/x-pageos-word');
      if (!meta) { addNotification({ title: '保存失败', body: '无法创建文件', type: 'error' }); return; }
      const ok = await fsApi.write(meta.uuid, html);
      if (ok) { setFileMeta({ uuid: meta.uuid, name: meta.name }); setModified(false); addNotification({ title: '已保存', body: meta.name, type: 'success' }); }
    } else {
      const ok = await fsApi.write(fileMeta.uuid, html);
      if (ok) { setModified(false); addNotification({ title: '已保存', body: fileMeta.name, type: 'success' }); }
      else addNotification({ title: '保存失败', type: 'error' });
    }
  };

  const newDoc = () => {
    if (editorRef.current) editorRef.current.innerHTML = '<p>开始撰写你的文档…</p>';
    setFileMeta(null);
    setModified(false);
  };

  // Ctrl+S handler
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileMeta]);

  const ToolBtn: React.FC<{ onClick: () => void; title: string; children: React.ReactNode; active?: boolean }> = ({ onClick, title, children, active }) => (
    <button className="app-toolbar-btn" onClick={onClick} title={title}
      style={active ? { background: 'rgba(0,120,212,0.18)' } : undefined}>{children}</button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f3f3f3' }}>
      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, padding: '6px 10px', background: 'white', borderBottom: '1px solid #e5e5e5' }}>
        <ToolBtn onClick={newDoc} title="新建"><FilePlus size={14} /></ToolBtn>
        <ToolBtn onClick={save} title="保存 (Ctrl+S)"><Save size={14} /></ToolBtn>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <ToolBtn onClick={() => exec('undo')} title="撤销"><Undo2 size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('redo')} title="重做"><Redo2 size={14} /></ToolBtn>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <select value={fontFamily} onChange={(e) => { setFontFamily(e.target.value); exec('fontName', e.target.value === '默认' ? 'sans-serif' : e.target.value); }}
          style={{ height: 26, padding: '0 6px', border: '1px solid #e5e5e5', borderRadius: 4, fontSize: 12 }}>
          {FONT_FAMILIES.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select value={fontSize} onChange={(e) => { setFontSize(e.target.value); exec('fontSize', String(Math.max(1, Math.min(7, Math.round(parseInt(e.target.value, 10) / 6))))); }}
          style={{ height: 26, padding: '0 6px', border: '1px solid #e5e5e5', borderRadius: 4, fontSize: 12 }}>
          {FONT_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input type="color" value={color} onChange={(e) => { setColor(e.target.value); exec('foreColor', e.target.value); }}
          title="文字颜色" style={{ width: 26, height: 26, border: '1px solid #e5e5e5', borderRadius: 4, padding: 2, cursor: 'pointer' }} />
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <ToolBtn onClick={() => exec('bold')} title="粗体"><Bold size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('italic')} title="斜体"><Italic size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('underline')} title="下划线"><Underline size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('strikeThrough')} title="删除线"><Strikethrough size={14} /></ToolBtn>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <ToolBtn onClick={() => exec('justifyLeft')} title="左对齐"><AlignLeft size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('justifyCenter')} title="居中"><AlignCenter size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('justifyRight')} title="右对齐"><AlignRight size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('insertUnorderedList')} title="无序列表"><List size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('insertOrderedList')} title="有序列表"><ListOrdered size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('formatBlock', 'h2')} title="标题"><Type size={14} /></ToolBtn>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: '#666' }}>{fileMeta?.name ?? '未命名文档'}{modified ? ' •' : ''}</span>
      </div>

      {/* Page area */}
      <div style={{ flex: 1, overflow: 'auto', padding: '24px', display: 'flex', justifyContent: 'center' }}>
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={() => setModified(true)}
          style={{
            width: 'min(800px, 100%)', minHeight: 'calc(100% - 0px)',
            background: 'white', padding: '48px 64px',
            boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
            outline: 'none', fontSize: 14, lineHeight: 1.7, color: '#222',
            fontFamily: fontFamily === '默认' ? 'inherit' : fontFamily,
          }}
        />
      </div>
    </div>
  );
};
