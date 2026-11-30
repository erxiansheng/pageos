import { useEffect, useRef, useState } from 'react';
import * as ace from 'ace-builds';
import 'ace-builds/src-noconflict/ext-searchbox';
import 'ace-builds/src-noconflict/theme-github';
import 'ace-builds/src-noconflict/theme-monokai';
import 'ace-builds/src-noconflict/mode-javascript';
import 'ace-builds/src-noconflict/mode-typescript';
import 'ace-builds/src-noconflict/mode-json';
import 'ace-builds/src-noconflict/mode-html';
import 'ace-builds/src-noconflict/mode-css';
import 'ace-builds/src-noconflict/mode-markdown';
import 'ace-builds/src-noconflict/mode-python';
import 'ace-builds/src-noconflict/mode-golang';
import 'ace-builds/src-noconflict/mode-rust';
import 'ace-builds/src-noconflict/mode-sh';
import 'ace-builds/src-noconflict/mode-yaml';
import 'ace-builds/src-noconflict/mode-xml';
import 'ace-builds/src-noconflict/mode-sql';
import 'ace-builds/src-noconflict/mode-toml';
import { fsApi } from '@/api/fs.api';
import { fsBus } from '@/lib/fsBus';
import { modal } from '@/components/Modal/Modal';
import { useSystemStore } from '@/store/system.store';
import { contentToArrayBuffer, downloadBlob } from '@/lib/officeFiles';
import type { AppProps } from '@/types/app.types';
import type { FSMeta } from '@/types/fs.types';

type OpenFile = { uuid: string; name: string; content: string };
const modes: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json',
  htm: 'html', html: 'html', css: 'css', md: 'markdown', markdown: 'markdown', py: 'python', go: 'golang',
  rs: 'rust', sh: 'sh', zsh: 'sh', yaml: 'yaml', yml: 'yaml', xml: 'xml', sql: 'sql', toml: 'toml',
};
const modeFor = (name: string) => 'ace/mode/' + (modes[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? 'text');
const isText = (file: FSMeta) => file.mimeType.startsWith('text/') ||
  ['application/json', 'application/javascript', 'application/xml'].includes(file.mimeType) ||
  modeFor(file.name) !== 'ace/mode/text' || /\.(txt|log|ini|conf)$/i.test(file.name);

ace.config.set('loadWorkerFromBlob', false);

export function CodeEditor({ initialFile }: AppProps) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<ace.Ace.Editor | null>(null);
  const sessions = useRef(new Map<string, ace.Ace.EditSession>());
  const [tabs, setTabs] = useState<OpenFile[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [folder, setFolder] = useState('/Documents');
  const [items, setItems] = useState<FSMeta[]>([]);
  const [status, setStatus] = useState('');
  const theme = useSystemStore(state => state.settings.theme);
  const active = tabs.find(file => file.uuid === activeId);

  useEffect(() => {
    let active = true;
    const refresh = () => void fsApi.list(folder).then(items => { if (active) setItems(items); })
      .catch(() => { if (active) setStatus('无法读取本机目录'); });
    refresh();
    const unsubscribe = fsBus.on(path => { if (path === '*' || path === folder) refresh(); });
    return () => { active = false; unsubscribe(); };
  }, [folder]);

  useEffect(() => {
    if (!host.current) return;
    const instance = ace.edit(host.current, { fontSize: 14, tabSize: 2, useSoftTabs: true });
    instance.setReadOnly(true);
    editor.current = instance;
    const resize = new ResizeObserver(() => instance.resize());
    resize.observe(host.current);
    const storedSessions = sessions.current;
    return () => {
      resize.disconnect();
      instance.destroy();
      storedSessions.forEach(session => session.destroy());
      storedSessions.clear();
      editor.current = null;
    };
  }, []);

  useEffect(() => {
    editor.current?.setTheme(theme === 'dark' ? 'ace/theme/monokai' : 'ace/theme/github');
  }, [theme]);

  useEffect(() => {
    if (!initialFile) return;
    let relevant = true;
    void readText(initialFile.content).then(content => {
      if (relevant) {
        setTabs(files => files.some(file => file.uuid === initialFile.uuid) ? files : [...files, { ...initialFile, content }]);
        setActiveId(initialFile.uuid);
      }
    }).catch(() => setStatus('无法读取本机文件'));
    return () => { relevant = false; };
  }, [initialFile]);

  useEffect(() => {
    const instance = editor.current;
    if (!instance) return;
    if (!active) {
      instance.setReadOnly(true);
      return;
    }
    let session = sessions.current.get(active.uuid);
    if (!session) {
      const uuid = active.uuid;
      const fileSession = ace.createEditSession(active.content);
      fileSession.setUseWorker(false);
      fileSession.setMode(modeFor(active.name));
      fileSession.on('change', () => {
        const content = fileSession.getValue();
        void fsApi.write(uuid, content).then(ok => setStatus(ok ? '已保存到本机' : '文件已移动或删除'))
          .catch(() => setStatus('保存失败，请检查浏览器存储空间'));
      });
      sessions.current.set(uuid, fileSession);
      session = fileSession;
    }
    instance.setSession(session);
    instance.setReadOnly(false);
    instance.focus();
  }, [active]);

  async function openFile(item: FSMeta) {
    if (!tabs.some(file => file.uuid === item.uuid)) {
      const content = await readText(await fsApi.read(item.uuid) ?? '');
      setTabs(files => files.some(file => file.uuid === item.uuid) ? files : [...files, { uuid: item.uuid, name: item.name, content }]);
    }
    setActiveId(item.uuid);
    setStatus('');
  }

  async function create() {
    const name = await modal.prompt('文件名', 'untitled.js', { title: '新建代码文件' });
    if (!name) return;
    const file = await fsApi.create(folder, name, 'file');
    if (!file) { setStatus('无法创建文件'); return; }
    fsBus.emit(folder);
    await openFile(file);
  }

  function closeTab(uuid: string) {
    const updated = tabs.filter(file => file.uuid !== uuid);
    if (activeId === uuid) setActiveId(updated.at(-1)?.uuid);
    setTabs(updated);
  }

  return (
    <div className="code-editor">
      <div className="code-editor-toolbar">
        <button className="app-toolbar-btn primary" onClick={() => void create().catch(() => setStatus('无法创建本机文件'))}>新建文件</button>
        <button className="app-toolbar-btn" type="button" disabled={!active} onClick={() => {
          if (active) downloadBlob(new Blob([editor.current?.getValue() ?? active.content], { type: 'text/plain' }), active.name);
        }}>下载</button>
        <span role="status">{status}</span>
      </div>
      <div className="code-editor-layout">
        <aside>
          <strong title={folder}>{folder}</strong>
          {folder !== '/' && <button type="button" onClick={() => setFolder(folder.slice(0, folder.lastIndexOf('/')) || '/')}>上一级</button>}
          {items.filter(item => item.type === 'directory' || isText(item)).map(item => (
            <button key={item.uuid} type="button" title={item.name} onClick={() => item.type === 'directory'
              ? setFolder(`${folder === '/' ? '' : folder}/${item.name}`)
              : void openFile(item).catch(() => setStatus('无法打开本机文件'))}>
              {item.type === 'directory' ? '📁 ' : ''}{item.name}
            </button>
          ))}
        </aside>
        <div className="code-editor-workspace">
          <div className="code-editor-tabs">
            {tabs.map(file => <div key={file.uuid} className={activeId === file.uuid ? 'active' : ''}>
              <button type="button" onClick={() => setActiveId(file.uuid)}>{file.name}</button>
              <button type="button" onClick={() => closeTab(file.uuid)} aria-label={`关闭 ${file.name}`}>×</button>
            </div>)}
          </div>
          {!active && <div className="code-editor-empty">打开文件，或新建一个代码文件</div>}
          <div ref={host} className="code-editor-surface" hidden={!active} />
        </div>
      </div>
    </div>
  );
}

async function readText(content: string) {
  return content.startsWith('data:') ? new TextDecoder().decode(await contentToArrayBuffer(content)) : content;
}
