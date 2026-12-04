import React, { useCallback, useEffect, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import htmlDocxUrl from 'html-docx-js/dist/html-docx.js?url';
import mammoth from 'mammoth/mammoth.browser';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';
import { modal } from '@/components/Modal/Modal';
import { useSystemStore } from '@/store/system.store';
import { fsBus } from '@/lib/fsBus';
import { DOCX_MIME, contentToArrayBuffer, downloadBlob, htmlDocument, isDataUrl } from '@/lib/officeFiles';
import {
  Bold, Italic, Underline, Strikethrough, AlignLeft, AlignCenter, AlignRight,
  List, ListOrdered, Save, FilePlus, Undo2, Redo2, Type, Upload, Download, Printer,
} from 'lucide-react';

const FONT_SIZES = ['12', '14', '16', '18', '20', '24', '28', '32', '40'];
const FONT_FAMILIES = ['默认', 'SimSun', 'KaiTi', 'Microsoft YaHei', 'Arial', 'Times New Roman', 'Courier New'];

interface HtmlDocxRuntime {
  asBlob(html: string, options?: Record<string, unknown>): Blob;
}

async function loadHtmlDocx(): Promise<HtmlDocxRuntime> {
  const existing = (window as Window & { htmlDocx?: HtmlDocxRuntime }).htmlDocx;
  if (existing) return existing;
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = htmlDocxUrl;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('无法加载 docx 生成器'));
    document.head.appendChild(script);
  });
  const loaded = (window as Window & { htmlDocx?: HtmlDocxRuntime }).htmlDocx;
  if (!loaded) throw new Error('docx 生成器不可用');
  return loaded;
}

function isDocx(name?: string, mimeType?: string, content?: string): boolean {
  return /\.docx$/i.test(name ?? '') || mimeType === DOCX_MIME || (isDataUrl(content) && content.slice(0, 120).includes(DOCX_MIME));
}

function mimeForName(name: string): string {
  return /\.wpsdoc$/i.test(name) ? 'application/x-pageos-word' : DOCX_MIME;
}

function ensureWordExtension(name: string): string {
  return /\.(wpsdoc|docx?|html?)$/i.test(name) ? name : `${name}.wpsdoc`;
}

function plainTextToHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
    .join('');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function loadHtml(content: string | undefined, name?: string, mimeType?: string): Promise<string> {
  if (!content) return '<p>开始撰写你的文档...</p>';
  if (/<\w+[^>]*>/.test(content)) return content;
  if (isDocx(name, mimeType, content)) {
    const buffer = await contentToArrayBuffer(content);
    const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
    return result.value || '<p><br></p>';
  }
  return /<\w+[^>]*>/.test(content) ? content : plainTextToHtml(content);
}

async function docxBlobFromHtml(html: string, title: string): Promise<Blob> {
  const htmlDocx = await loadHtmlDocx();
  return htmlDocx.asBlob(htmlDocument(html, title), {
    orientation: 'portrait',
    margins: { top: 720, right: 720, bottom: 720, left: 720 },
  });
}

async function contentForName(name: string, html: string): Promise<string> {
  void name;
  return html;
}

export const WpsWord: React.FC<AppProps> = ({ initialFile }) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const [fileMeta, setFileMeta] = useState<{ uuid: string; name: string; mimeType?: string } | null>(
    initialFile ? { uuid: initialFile.uuid, name: initialFile.name, mimeType: initialFile.mimeType } : null,
  );
  const [modified, setModified] = useState(false);
  const [loading, setLoading] = useState(false);
  const [color, setColor] = useState('#222222');
  const [fontSize, setFontSize] = useState('16');
  const [fontFamily, setFontFamily] = useState('默认');
  const addNotification = useSystemStore((state) => state.addNotification);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadHtml(initialFile?.content, initialFile?.name, initialFile?.mimeType)
      .then((html) => {
        if (!alive || !editorRef.current) return;
        editorRef.current.innerHTML = DOMPurify.sanitize(html);
        setModified(false);
      })
      .catch(() => {
        if (!alive || !editorRef.current) return;
        editorRef.current.innerHTML = '<p>无法解析该文档。</p>';
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [initialFile?.content, initialFile?.mimeType, initialFile?.name]);

  const exec = useCallback((cmd: string, value?: string) => {
    document.execCommand(cmd, false, value);
    setModified(true);
    editorRef.current?.focus();
  }, []);

  const save = useCallback(async () => {
    if (!editorRef.current) return;
    const promptedName = fileMeta?.name ?? await modal.prompt('保存为：', '新建文档.wpsdoc', { title: '保存文档' });
    const targetName = promptedName ? ensureWordExtension(promptedName) : '';
    if (!targetName) return;
    let payload: string;
    try {
      payload = await contentForName(targetName, editorRef.current.innerHTML);
    } catch {
      addNotification({ title: '保存失败', body: '无法加载 docx 生成器，请检查网络后重试', type: 'error' });
      return;
    }
    if (!fileMeta) {
      const meta = await fsApi.create('/Documents', targetName, 'file', mimeForName(targetName));
      if (!meta) { addNotification({ title: '保存失败', body: '无法创建文件', type: 'error' }); return; }
      const ok = await fsApi.write(meta.uuid, payload);
      if (ok) {
        setFileMeta({ uuid: meta.uuid, name: meta.name, mimeType: meta.mimeType });
        setModified(false);
        fsBus.emit('/Documents');
        addNotification({ title: '已保存', body: meta.name, type: 'success' });
      }
      return;
    }
    const ok = await fsApi.write(fileMeta.uuid, payload);
    if (ok) {
      setModified(false);
      fsBus.emit('*');
      addNotification({ title: '已保存', body: fileMeta.name, type: 'success' });
    } else addNotification({ title: '保存失败', type: 'error' });
  }, [addNotification, fileMeta]);

  const createDoc = () => {
    if (editorRef.current) editorRef.current.innerHTML = '<p>开始撰写你的文档...</p>';
    setFileMeta(null);
    setModified(false);
  };

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 's') { event.preventDefault(); save(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [save]);

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editorRef.current) return;
    try {
      if (/\.docx$/i.test(file.name)) {
        const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
        editorRef.current.innerHTML = DOMPurify.sanitize(result.value) || '<p><br></p>';
      } else {
        const text = await file.text();
        editorRef.current.innerHTML = DOMPurify.sanitize(/<\w+[^>]*>/.test(text) ? text : plainTextToHtml(text));
      }
      setFileMeta(null);
      setModified(true);
      addNotification({ title: '导入完成', body: file.name, type: 'success' });
    } catch {
      addNotification({ title: '导入失败', body: '无法解析该文档', type: 'error' });
    }
  };

  const exportDocx = async () => {
    if (!editorRef.current) return;
    const baseName = fileMeta?.name.replace(/\.[^.]+$/, '') || '文档';
    try {
      downloadBlob(await docxBlobFromHtml(editorRef.current.innerHTML, baseName), `${baseName}.docx`);
    } catch {
      addNotification({ title: '导出失败', body: '无法加载 docx 生成器，请检查网络后重试', type: 'error' });
    }
  };

  const printDoc = () => {
    const html = editorRef.current?.innerHTML ?? '';
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(htmlDocument(html, fileMeta?.name ?? '文档'));
    doc.close();
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    window.setTimeout(() => frame.remove(), 1000);
  };

  const ToolBtn: React.FC<{ onClick: () => void; title: string; children: React.ReactNode; active?: boolean }> = ({ onClick, title, children, active }) => (
    <button className="app-toolbar-btn" onClick={onClick} title={title}
      style={active ? { background: 'rgba(0,120,212,0.18)' } : undefined}>{children}</button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--win-surface)', color: 'var(--win-text)' }}>
      <input ref={importInputRef} type="file" accept=".docx,.html,.htm,.txt,.md" style={{ display: 'none' }} onChange={handleImport} />
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, padding: '6px 10px', background: 'var(--win-control-bg)', borderBottom: '1px solid var(--win-surface-stroke)' }}>
        <ToolBtn onClick={createDoc} title="新建"><FilePlus size={14} /></ToolBtn>
        <ToolBtn onClick={save} title="保存到云文档 (Ctrl+S)"><Save size={14} /></ToolBtn>
        <ToolBtn onClick={() => importInputRef.current?.click()} title="导入 docx / html / txt"><Upload size={14} /></ToolBtn>
        <ToolBtn onClick={exportDocx} title="导出 docx"><Download size={14} /></ToolBtn>
        <ToolBtn onClick={printDoc} title="打印"><Printer size={14} /></ToolBtn>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <ToolBtn onClick={() => exec('undo')} title="撤销"><Undo2 size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('redo')} title="重做"><Redo2 size={14} /></ToolBtn>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <select value={fontFamily} onChange={(event) => { setFontFamily(event.target.value); exec('fontName', event.target.value === '默认' ? 'sans-serif' : event.target.value); }}
          style={{ height: 26, padding: '0 6px', border: '1px solid #e5e5e5', borderRadius: 4, fontSize: 12 }}>
          {FONT_FAMILIES.map((family) => <option key={family} value={family}>{family}</option>)}
        </select>
        <select value={fontSize} onChange={(event) => { setFontSize(event.target.value); exec('fontSize', String(Math.max(1, Math.min(7, Math.round(parseInt(event.target.value, 10) / 6))))); }}
          style={{ height: 26, padding: '0 6px', border: '1px solid #e5e5e5', borderRadius: 4, fontSize: 12 }}>
          {FONT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
        <input type="color" value={color} onChange={(event) => { setColor(event.target.value); exec('foreColor', event.target.value); }}
          title="文字颜色" style={{ width: 26, height: 26, border: '1px solid #e5e5e5', borderRadius: 4, padding: 2, cursor: 'pointer' }} />
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <ToolBtn onClick={() => exec('bold')} title="粗体"><Bold size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('italic')} title="斜体"><Italic size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('underline')} title="下划线"><Underline size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('strikeThrough')} title="删除线"><Strikethrough size={14} /></ToolBtn>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <ToolBtn onClick={() => exec('justifyLeft')} title="左对齐"><AlignLeft size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('justifyCenter')} title="居中"><AlignCenter size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('justifyRight')} title="右对齐"><AlignRight size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('insertUnorderedList')} title="无序列表"><List size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('insertOrderedList')} title="有序列表"><ListOrdered size={14} /></ToolBtn>
        <ToolBtn onClick={() => exec('formatBlock', 'h2')} title="标题"><Type size={14} /></ToolBtn>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--win-text-secondary)' }}>{loading ? '载入中...' : fileMeta?.name ?? '未命名文档'}{modified ? ' •' : ''}</span>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: '24px', display: 'flex', justifyContent: 'center' }}>
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={() => setModified(true)}
          style={{
            width: 'min(800px, 100%)', minHeight: 'calc(100% - 0px)', background: 'white', colorScheme: 'light', padding: '48px 64px',
            boxShadow: '0 2px 12px rgba(0,0,0,0.08)', outline: 'none', fontSize: 14, lineHeight: 1.7, color: '#222',
            fontFamily: fontFamily === '默认' ? 'inherit' : fontFamily,
          }}
        />
      </div>
    </div>
  );
};