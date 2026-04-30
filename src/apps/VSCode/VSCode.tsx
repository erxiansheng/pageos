import React, { useEffect, useState, useCallback, useRef } from 'react';
import Editor, { loader } from '@monaco-editor/react';
import type { AppProps } from '@/types/app.types';
import type { FSMeta } from '@/types/fs.types';
import { fsApi } from '@/api/fs.api';
import { modal } from '@/components/Modal/Modal';
import { useContextMenu } from '@/hooks/useContextMenu';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { desktopClipboard } from '@/lib/desktopClipboard';
import { fsBus } from '@/lib/fsBus';
import { downloadBlob } from '@/lib/officeFiles';
import { useSystemStore } from '@/store/system.store';
import {
  Folder, FolderOpen, FileText, ChevronRight, ChevronDown,
  X, Save, Files, Search, Plus, RefreshCw, Play, SquareTerminal, Download,
  Upload,
} from 'lucide-react';

/* ── Code execution ───────────────────────────────────────────────────────
 * Browser-only execution surface used by the "Run" button and right-click
 * menu. Pyodide is loaded lazily from a CDN the first time a Python file is
 * executed. JS/TS reuse the existing iframe sandbox; Node.js piggybacks on
 * the JS sandbox (since real Node isn't available in a browser); Go falls
 * back to a friendly "not supported" notice.
 * ─────────────────────────────────────────────────────────────────────── */
const RUNNABLE_LANGS = new Set(['html', 'javascript', 'typescript', 'python', 'go']);

// Use CDN copy of Monaco to avoid bundling its workers
loader.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.0/min/vs' } });

interface OpenTab {
  uuid: string;
  name: string;
  language: string;
  content: string;
  dirty: boolean;
  parent: string;
}

interface TreeNode {
  meta: FSMeta;
  expanded: boolean;
  children?: FSMeta[];
}

interface SearchHit {
  meta: FSMeta;
  path: string;
  line: number;
  preview: string;
}

function detectLanguage(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
    json: 'json', md: 'markdown', html: 'html', htm: 'html', css: 'css',
    scss: 'scss', less: 'less', xml: 'xml', yml: 'yaml', yaml: 'yaml',
    py: 'python', java: 'java', c: 'c', cpp: 'cpp', h: 'c', hpp: 'cpp',
    cs: 'csharp', go: 'go', rs: 'rust', php: 'php', rb: 'ruby',
    sh: 'shell', bash: 'shell', sql: 'sql', txt: 'plaintext',
  };
  return map[ext] ?? 'plaintext';
}

export const VSCode: React.FC<AppProps> = ({ initialFile }) => {
  const [tree, setTree] = useState<Map<string, TreeNode>>(new Map());
  const [rootItems, setRootItems] = useState<FSMeta[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeUuid, setActiveUuid] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [view, setView] = useState<'explorer' | 'search'>('explorer');
  const [wordWrap, setWordWrap] = useState(true);
  const [editorFontSize, setEditorFontSize] = useState(13);
  const editorRef = useRef<unknown>(null);
  const [outputOpen, setOutputOpen] = useState(false);
  const [outputLogs, setOutputLogs] = useState<{ kind: 'log' | 'error' | 'warn' | 'info'; text: string }[]>([]);
  const [runMode, setRunMode] = useState<'console' | 'preview'>('console');
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const [running, setRunning] = useState(false);
  const [outputHeight, setOutputHeight] = useState<number>(() => {
    const saved = parseInt(localStorage.getItem('pageos:vscode:outputH') ?? '', 10);
    return isNaN(saved) ? 220 : Math.max(80, Math.min(800, saved));
  });
  // Project root: where the explorer tree starts. Persisted in localStorage.
  const [projectRoot, setProjectRoot] = useState<string>(() => localStorage.getItem('pageos:vscode:projectRoot') ?? '/');
  const [showProjectPicker, setShowProjectPicker] = useState<boolean>(() => !localStorage.getItem('pageos:vscode:projectRoot'));
  const [clipboardEntry, setClipboardEntry] = useState(desktopClipboard.get());
  const [dragTargetPath, setDragTargetPath] = useState<string | null>(null);
  const [explorerDragOver, setExplorerDragOver] = useState(false);
  const { menu: treeMenu, open: openTreeMenu, close: closeTreeMenu } = useContextMenu();
  const addNotification = useSystemStore((s) => s.addNotification);
  const pyodideRef = useRef<unknown>(null);

  const loadDir = useCallback(async (path: string): Promise<FSMeta[]> => {
    const items = await fsApi.list(path);
    return items.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, []);

  useEffect(() => { loadDir(projectRoot).then(setRootItems); }, [loadDir, projectRoot]);

  useEffect(() => {
    if (initialFile?.content !== undefined && initialFile.uuid) {
      openFile({
        uuid: initialFile.uuid,
        name: initialFile.name ?? 'untitled',
        type: 'file',
        parent: '/',
        size: 0,
        mimeType: initialFile.mimeType ?? 'text/plain',
        createdAt: 0, modifiedAt: 0,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => desktopClipboard.subscribe(setClipboardEntry), []);

  const toggleDir = async (meta: FSMeta) => {
    const key = meta.uuid;
    const cur = tree.get(key);
    if (cur && cur.expanded) {
      const next = new Map(tree); next.set(key, { ...cur, expanded: false }); setTree(next);
      return;
    }
    const path = meta.parent === '/' ? `/${meta.name}` : `${meta.parent}/${meta.name}`;
    const children = await loadDir(path);
    const next = new Map(tree); next.set(key, { meta, expanded: true, children }); setTree(next);
  };

  const openFile = async (meta: FSMeta) => {
    if (tabs.find(t => t.uuid === meta.uuid)) { setActiveUuid(meta.uuid); return; }
    const content = await fsApi.read(meta.uuid);
    let text = content ?? '';
    if (text.startsWith('data:')) {
      const m = text.match(/^data:[^;]+;base64,(.*)$/);
      if (m) { try { text = atob(m[1]); } catch { /* binary */ text = '[二进制文件无法编辑]'; } }
    }
    const tab: OpenTab = {
      uuid: meta.uuid, name: meta.name, language: detectLanguage(meta.name),
      content: text, dirty: false, parent: meta.parent,
    };
    setTabs(t => [...t, tab]);
    setActiveUuid(meta.uuid);
  };

  const closeTab = async (uuid: string) => {
    const tab = tabs.find(t => t.uuid === uuid);
    if (tab?.dirty && !(await modal.confirm(`${tab.name} 有未保存的修改，确定关闭？`, { title: '未保存', danger: true, okText: '关闭' }))) return;
    setTabs(t => {
      const next = t.filter(x => x.uuid !== uuid);
      if (uuid === activeUuid) setActiveUuid(next[next.length - 1]?.uuid ?? null);
      return next;
    });
  };

  const saveActive = async () => {
    const tab = tabs.find(t => t.uuid === activeUuid);
    if (!tab) return;
    const ok = await fsApi.write(tab.uuid, tab.content);
    if (ok) setTabs(t => t.map(x => x.uuid === tab.uuid ? { ...x, dirty: false } : x));
  };

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); saveActive(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUuid, tabs]);

  const itemPath = (meta: FSMeta) => meta.parent === '/' ? `/${meta.name}` : `${meta.parent}/${meta.name}`;

  const refreshRoot = useCallback(() => {
    setTree(new Map());
    loadDir(projectRoot).then(setRootItems);
    fsBus.emit(projectRoot);
  }, [loadDir, projectRoot]);

  const newFile = async (parent = projectRoot) => {
    const name = await modal.prompt('输入新文件名：', 'untitled.txt', { title: '新建文件' });
    if (!name) return;
    const meta = await fsApi.create(parent, name, 'file', 'text/plain');
    if (meta) { openFile(meta); refreshRoot(); addNotification({ title: '已创建文件', body: meta.name, type: 'success', duration: 1600 }); }
  };

  const newFolder = async (parent = projectRoot) => {
    const name = await modal.prompt('输入文件夹名：', 'src', { title: '新建文件夹' });
    if (!name) return;
    const meta = await fsApi.create(parent, name, 'directory');
    if (meta) { refreshRoot(); addNotification({ title: '已创建文件夹', body: meta.name, type: 'success', duration: 1600 }); }
  };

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
    if (!result) { addNotification({ title: '粘贴失败', body: entry.item.name, type: 'error' }); return; }
    if (entry.mode === 'cut') desktopClipboard.clear();
    refreshRoot();
    addNotification({ title: entry.mode === 'cut' ? '已移动' : '已复制', body: result.name, type: 'success', duration: 1600 });
  }, [addNotification, canPasteInto, refreshRoot]);

  const uploadFilesTo = useCallback(async (parent: string, files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;
    let uploaded = 0;
    for (const file of incoming) {
      if (file.size > 25 * 1024 * 1024) { modal.alert(`${file.name} 超过 25MB 限制`, { title: '上传失败' }); continue; }
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('read failed'));
        reader.readAsDataURL(file);
      }).catch(() => null);
      if (!content) continue;
      const meta = await fsApi.upload(parent, file.name, content, file.type || 'application/octet-stream');
      if (meta) uploaded++;
    }
    if (uploaded) {
      refreshRoot();
      addNotification({ title: '已上传文件', body: `${uploaded} 个文件到 ${parent}`, type: 'success', duration: 1800 });
    }
  }, [addNotification, refreshRoot]);

  const pickUpload = (parent = projectRoot) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.onchange = () => uploadFilesTo(parent, input.files ?? []);
    input.click();
  };

  const findMetaByUuid = useCallback((uuid: string): FSMeta | null => {
    for (const item of rootItems) if (item.uuid === uuid) return item;
    for (const node of tree.values()) {
      if (node.meta.uuid === uuid) return node.meta;
      const child = node.children?.find((item) => item.uuid === uuid);
      if (child) return child;
    }
    return null;
  }, [rootItems, tree]);

  const moveFsItemTo = useCallback(async (uuid: string, targetPath: string) => {
    const source = findMetaByUuid(uuid);
    if (source) {
      const sourcePath = itemPath(source);
      if (source.parent === targetPath) return;
      if (source.type === 'directory' && (targetPath === sourcePath || targetPath.startsWith(`${sourcePath}/`))) {
        addNotification({ title: '无法移动', body: '不能把文件夹移动到它自己或它的子文件夹中', type: 'warning' });
        return;
      }
    }
    const result = await fsApi.move(uuid, targetPath);
    if (!result) { addNotification({ title: '移动失败', body: '无法移动到目标文件夹', type: 'error' }); return; }
    refreshRoot();
    addNotification({ title: '已移动', body: result.name, type: 'success', duration: 1400 });
  }, [addNotification, findMetaByUuid, refreshRoot]);

  const saveAll = async () => {
    const dirty = tabs.filter((tab) => tab.dirty);
    for (const tab of dirty) await fsApi.write(tab.uuid, tab.content);
    if (dirty.length) {
      setTabs((current) => current.map((tab) => tab.dirty ? { ...tab, dirty: false } : tab));
      addNotification({ title: '已保存全部', body: `${dirty.length} 个文件`, type: 'success', duration: 1600 });
    }
  };

  const downloadActive = () => {
    if (!active) return;
    downloadBlob(new Blob([active.content], { type: 'text/plain;charset=utf-8' }), active.name);
  };

  const formatActive = () => {
    if (!active) return;
    if (active.language !== 'json') {
      addNotification({ title: '暂只支持 JSON 格式化', type: 'info', duration: 1600 });
      return;
    }
    try {
      const formatted = JSON.stringify(JSON.parse(active.content), null, 2);
      setTabs((current) => current.map((tab) => tab.uuid === active.uuid ? { ...tab, content: formatted, dirty: true } : tab));
    } catch {
      addNotification({ title: '格式化失败', body: 'JSON 语法不正确', type: 'error' });
    }
  };

  const runSearch = useCallback(async () => {
    const query = search.trim().toLowerCase();
    if (!query) { setSearchResults([]); return; }
    setSearching(true);
    const hits: SearchHit[] = [];
    const walk = async (dir: string) => {
      if (hits.length >= 200) return;
      const entries = await loadDir(dir);
      for (const entry of entries) {
        if (hits.length >= 200) break;
        const path = itemPath(entry);
        if (entry.name.toLowerCase().includes(query)) hits.push({ meta: entry, path, line: 0, preview: entry.type === 'directory' ? '文件夹名称匹配' : '文件名匹配' });
        if (entry.type === 'directory') {
          await walk(path);
          continue;
        }
        if (entry.size > 1024 * 1024 || entry.mimeType.startsWith('image/') || entry.mimeType.startsWith('audio/') || entry.mimeType.startsWith('video/')) continue;
        const content = await fsApi.read(entry.uuid);
        if (!content || content.startsWith('data:')) continue;
        const lines = content.split(/\r?\n/);
        const lineIndex = lines.findIndex((line) => line.toLowerCase().includes(query));
        if (lineIndex >= 0) hits.push({ meta: entry, path, line: lineIndex + 1, preview: lines[lineIndex].trim().slice(0, 160) });
      }
    };
    await walk(projectRoot);
    setSearchResults(hits);
    setSearching(false);
  }, [loadDir, projectRoot, search]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.__pageosVSCode === 'console') {
        setOutputLogs((l) => [...l, { kind: e.data.level, text: e.data.text }]);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  const active = tabs.find(t => t.uuid === activeUuid);

  /** Lazily load the Pyodide runtime from a CDN. */
  const loadPyodide = async (): Promise<unknown> => {
    if (pyodideRef.current) return pyodideRef.current;
    setOutputLogs((l) => [...l, { kind: 'info', text: '首次运行 Python，正在加载 Pyodide 运行时（约 10MB）…' }]);
    if (!(window as unknown as { loadPyodide?: unknown }).loadPyodide) {
      await new Promise<void>((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/pyodide/v0.28.0/full/pyodide.js';
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('无法加载 Pyodide 脚本，请检查网络。'));
        document.head.appendChild(s);
      });
    }
    type PyLoader = (opts: { indexURL: string; stdout: (s: string) => void; stderr: (s: string) => void }) => Promise<unknown>;
    const loader = (window as unknown as { loadPyodide: PyLoader }).loadPyodide;
    pyodideRef.current = await loader({
      indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.28.0/full/',
      stdout: (s: string) => setOutputLogs((l) => [...l, { kind: 'log', text: s }]),
      stderr: (s: string) => setOutputLogs((l) => [...l, { kind: 'error', text: s }]),
    });
    return pyodideRef.current;
  };

  const runCode = async (lang: string, code: string, name: string) => {
    setOutputOpen(true);
    setOutputLogs([{ kind: 'info', text: `▶ 运行 ${name} (${lang})` }]);
    setRunning(true);
    try {
      if (lang === 'html') {
        setRunMode('preview');
        setPreviewSrc(code);
        return;
      }
      if (lang === 'javascript' || lang === 'typescript') {
        setRunMode('console');
        // Strip a few simple TS-only constructs so trivial TS snippets work.
        const jsCode = lang === 'typescript'
          ? code.replace(/:\s*[A-Za-z_$][\w$<>,\[\]\s|&?']*(?=\s*[=,)\];])/g, '')
                .replace(/\binterface\s+\w+\s*\{[^}]*\}/g, '')
                .replace(/\btype\s+\w+\s*=[^;]+;/g, '')
                .replace(/\b(public|private|protected|readonly)\s+/g, '')
                .replace(/\bas\s+[A-Za-z_$][\w$<>,\[\]\s|&?']*/g, '')
          : code;
        const harness = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>
(function(){
  function send(level, args){
    try { parent.postMessage({ __pageosVSCode: 'console', level: level, text: Array.from(args).map(function(a){ try { return typeof a === 'object' ? JSON.stringify(a) : String(a); } catch(e){ return String(a); } }).join(' ') }, '*'); } catch(e){}
  }
  ['log','warn','info','error'].forEach(function(k){ var orig = console[k]; console[k] = function(){ send(k, arguments); orig && orig.apply(console, arguments); }; });
  window.addEventListener('error', function(ev){ send('error', [ev.message + ' @ ' + ev.lineno + ':' + ev.colno]); });
  try { new Function(${JSON.stringify(jsCode)})(); } catch(err){ send('error', [String(err)]); }
})();
<\/script></body></html>`;
        setPreviewSrc(harness);
        return;
      }
      if (lang === 'python') {
        setRunMode('console');
        try {
          const py = await loadPyodide() as { runPythonAsync: (s: string) => Promise<unknown> };
          await py.runPythonAsync(code);
          setOutputLogs((l) => [...l, { kind: 'info', text: '✓ 程序运行结束。' }]);
        } catch (err) {
          setOutputLogs((l) => [...l, { kind: 'error', text: String(err) }]);
        }
        return;
      }
      if (lang === 'go') {
        setRunMode('console');
        setOutputLogs((l) => [...l, {
          kind: 'warn',
          text: 'Go 代码无法在浏览器中直接执行。请在本地使用 `go run` 运行，或将其编译为 WebAssembly 后通过自定义 HTML 页面加载。',
        }]);
        return;
      }
      setOutputLogs((l) => [...l, { kind: 'error', text: `暂不支持运行 ${lang}` }]);
    } finally {
      setRunning(false);
    }
  };

  const runActive = () => { if (active) runCode(active.language, active.content, active.name); };

  /** Run a file directly from the explorer tree (right-click → 运行)。 */
  const runFromTree = async (meta: FSMeta) => {
    const lang = detectLanguage(meta.name);
    if (!RUNNABLE_LANGS.has(lang)) {
      modal.alert(`暂不支持运行 .${meta.name.split('.').pop()} 文件`, { title: '不支持' });
      return;
    }
    const content = await fsApi.read(meta.uuid);
    let text = content ?? '';
    if (text.startsWith('data:')) {
      const m = text.match(/^data:[^;]+;base64,(.*)$/);
      if (m) { try { text = atob(m[1]); } catch { text = ''; } }
    }
    runCode(lang, text, meta.name);
  };

  const canRun = !!active && RUNNABLE_LANGS.has(active.language);

  const handleTreeRightClick = (e: React.MouseEvent, meta: FSMeta) => {
    e.preventDefault();
    e.stopPropagation();
    const isDir = meta.type === 'directory';
    const lang = detectLanguage(meta.name);
    const runnable = !isDir && RUNNABLE_LANGS.has(lang);
    const targetPath = isDir ? itemPath(meta) : meta.parent;
    openTreeMenu(e, [
      isDir
        ? { label: '展开 / 折叠', icon: '📂', onClick: () => toggleDir(meta) }
        : { label: '打开', icon: '📂', onClick: () => openFile(meta) },
      ...(runnable ? [{
        label: `运行 (${lang})`,
        icon: '▶️',
        onClick: () => runFromTree(meta),
      }] : []),
      { divider: true },
      ...(isDir ? [
        { label: '新建文件', icon: '📄', onClick: () => newFile(targetPath) },
        { label: '新建文件夹', icon: '📁', onClick: () => newFolder(targetPath) },
        { label: '上传文件到此文件夹', icon: '⬆️', onClick: () => pickUpload(targetPath) },
        { label: '粘贴到此文件夹', icon: '📥', disabled: !clipboardEntry || !canPasteInto(targetPath), onClick: () => pasteTo(targetPath) },
        { divider: true },
      ] : []),
      { label: '复制', icon: '📋', onClick: () => { desktopClipboard.set({ mode: 'copy', item: meta }); addNotification({ title: '已复制', body: meta.name, type: 'info', duration: 1600 }); } },
      { label: '剪切', icon: '✂️', onClick: () => { desktopClipboard.set({ mode: 'cut', item: meta }); addNotification({ title: '已剪切', body: meta.name, type: 'info', duration: 1600 }); } },
      ...(!isDir ? [{ label: '下载', icon: '⬇️', onClick: async () => { const content = await fsApi.read(meta.uuid); downloadBlob(new Blob([content ?? ''], { type: 'text/plain;charset=utf-8' }), meta.name); } }] : []),
      { divider: true },
      {
        label: '重命名', icon: '✏️',
        onClick: async () => {
          const next = await modal.prompt('新名称：', meta.name, { title: '重命名' });
          if (next && next.trim() && next !== meta.name) { await fsApi.rename(meta.uuid, next.trim()); refreshRoot(); }
        },
      },
      {
        label: '删除', icon: '🗑️', danger: true,
        onClick: async () => {
          if (!(await modal.confirm(`删除「${meta.name}」？`, { title: '删除', danger: true, okText: '删除' }))) return;
          await fsApi.delete(meta.uuid); refreshRoot();
          setTabs((t) => t.filter((x) => x.uuid !== meta.uuid));
        },
      },
    ]);
  };

  const renderNode = (meta: FSMeta, depth: number): React.ReactNode => {
    const node = tree.get(meta.uuid);
    const expanded = node?.expanded ?? false;
    const isDir = meta.type === 'directory';
    const matchesSearch = !search || meta.name.toLowerCase().includes(search.toLowerCase());
    if (!matchesSearch && !isDir) return null;
    return (
      <React.Fragment key={meta.uuid}>
        <div onClick={() => isDir ? toggleDir(meta) : openFile(meta)}
          onContextMenu={(e) => handleTreeRightClick(e, meta)}
          draggable
          onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('application/x-pageos-uuid', meta.uuid); }}
          onDragOver={(e) => { if (isDir) { e.preventDefault(); setDragTargetPath(itemPath(meta)); } }}
          onDragLeave={() => { if (dragTargetPath === itemPath(meta)) setDragTargetPath(null); }}
          onDrop={async (e) => {
            if (!isDir) return;
            e.preventDefault(); e.stopPropagation();
            const targetPath = itemPath(meta);
            setDragTargetPath(null);
            const files = e.dataTransfer.files;
            if (files.length) { await uploadFilesTo(targetPath, files); return; }
            const uuid = e.dataTransfer.getData('application/x-pageos-uuid');
            if (uuid && uuid !== meta.uuid) await moveFsItemTo(uuid, targetPath);
          }}
          style={{
            display: 'flex', alignItems: 'center', gap: 4, padding: '2px 6px',
            paddingLeft: 6 + depth * 12, cursor: 'pointer', fontSize: 12,
            color: '#cccccc',
            background: dragTargetPath === itemPath(meta) ? 'rgba(22,163,74,0.22)' : undefined,
            outline: dragTargetPath === itemPath(meta) ? '1px dashed rgba(34,197,94,0.65)' : undefined,
          }}
          onMouseEnter={e => { if (dragTargetPath !== itemPath(meta)) e.currentTarget.style.background = '#2a2d2e'; }}
          onMouseLeave={e => { if (dragTargetPath !== itemPath(meta)) e.currentTarget.style.background = 'transparent'; }}>
          {isDir ? (expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : <span style={{ width: 12 }} />}
          {isDir ? (expanded ? <FolderOpen size={14} color="#dcb67a" /> : <Folder size={14} color="#dcb67a" />) : <FileText size={14} color="#75beff" />}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.name}</span>
        </div>
        {isDir && expanded && node?.children?.map(c => renderNode(c, depth + 1))}
      </React.Fragment>
    );
  };

  return (
    <>
    {showProjectPicker && (
      <ProjectPicker
        defaultPath="/Documents/MyProject"
        onCancel={() => {
          // Skip without setting → fall back to root, but remember choice
          localStorage.setItem('pageos:vscode:projectRoot', '/');
          setProjectRoot('/');
          setShowProjectPicker(false);
        }}
        onConfirm={async (path) => {
          let target = path.trim() || '/Documents/MyProject';
          if (!target.startsWith('/')) target = '/' + target;
          // Remove trailing slashes (except root)
          if (target.length > 1) target = target.replace(/\/+$/, '');
          // Ensure directory exists by walking and creating segments as needed.
          const segs = target.split('/').filter(Boolean);
          let cur = '';
          for (const s of segs) {
            const parent = cur === '' ? '/' : cur;
            const list = await fsApi.list(parent).catch(() => []);
            if (!list.find((x) => x.name === s && x.type === 'directory')) {
              await fsApi.create(parent, s, 'directory');
            }
            cur = parent === '/' ? `/${s}` : `${parent}/${s}`;
          }
          localStorage.setItem('pageos:vscode:projectRoot', target);
          setProjectRoot(target);
          setShowProjectPicker(false);
        }}
      />
    )}
    <div style={{ display: 'flex', height: '100%', background: '#1e1e1e', color: '#cccccc', fontSize: 13, fontFamily: "'Segoe UI', system-ui" }}>
      {/* Activity bar */}
      <div style={{ width: 48, background: '#333333', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '8px 0', gap: 12 }}>
        <button onClick={() => setView('explorer')} title="资源管理器"
          style={{ background: 'none', border: 'none', color: view === 'explorer' ? 'white' : '#888', cursor: 'pointer', borderLeft: view === 'explorer' ? '2px solid white' : '2px solid transparent', padding: 4 }}>
          <Files size={22} />
        </button>
        <button onClick={() => setView('search')} title="搜索"
          style={{ background: 'none', border: 'none', color: view === 'search' ? 'white' : '#888', cursor: 'pointer', borderLeft: view === 'search' ? '2px solid white' : '2px solid transparent', padding: 4 }}>
          <Search size={22} />
        </button>
      </div>

      {/* Side panel */}
      <div style={{ width: 240, background: '#252526', borderRight: '1px solid #1e1e1e', display: 'flex', flexDirection: 'column', flexShrink: 0 }}>
        <div style={{ padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#bbb', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={projectRoot}>
            {view === 'explorer' ? (projectRoot === '/' ? '资源管理器' : projectRoot.split('/').pop() || '资源管理器') : '搜索'}
          </span>
          {view === 'explorer' && (
            <button onClick={() => setShowProjectPicker(true)} title="打开文件夹 / 切换项目"
              style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer' }}>
              <FolderOpen size={13} />
            </button>
          )}
          <button onClick={() => newFile()} title="新建文件" style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer' }}><Plus size={14} /></button>
          <button onClick={() => newFolder()} title="新建文件夹" style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer', fontSize: 13 }}>📁</button>
          <button onClick={() => pickUpload(projectRoot)} title="上传文件到项目根目录" style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer' }}><Upload size={13} /></button>
          <button onClick={() => pasteTo(projectRoot)} disabled={!clipboardEntry || !canPasteInto(projectRoot)} title="粘贴到项目根目录"
            style={{ background: 'none', border: 'none', color: clipboardEntry && canPasteInto(projectRoot) ? '#bbb' : '#555', cursor: clipboardEntry && canPasteInto(projectRoot) ? 'pointer' : 'not-allowed', fontSize: 13 }}>📥</button>
          <button onClick={refreshRoot} title="刷新" style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer' }}><RefreshCw size={12} /></button>
        </div>
        {view === 'search' && (
          <div style={{ display: 'flex', gap: 4, margin: '0 8px 8px' }}>
            <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') runSearch(); }} placeholder="搜索文件名和文本"
              style={{ flex: 1, minWidth: 0, padding: '4px 8px', background: '#3c3c3c', border: '1px solid #3c3c3c', color: 'white', fontSize: 12, borderRadius: 2 }} />
            <button onClick={runSearch} title="搜索" style={{ border: '1px solid #3c3c3c', background: '#0e639c', color: 'white', borderRadius: 2, padding: '0 8px', cursor: 'pointer' }}>
              <Search size={12} />
            </button>
          </div>
        )}
        <div
          style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', outline: explorerDragOver ? '1px dashed rgba(34,197,94,0.7)' : undefined, outlineOffset: -2 }}
          onDragOver={(e) => { e.preventDefault(); if (view === 'explorer') setExplorerDragOver(true); }}
          onDragLeave={() => setExplorerDragOver(false)}
          onDrop={async (e) => {
            if (view !== 'explorer') return;
            e.preventDefault();
            setExplorerDragOver(false);
            const files = e.dataTransfer.files;
            if (files.length) { await uploadFilesTo(projectRoot, files); return; }
            const uuid = e.dataTransfer.getData('application/x-pageos-uuid');
            if (uuid) await moveFsItemTo(uuid, projectRoot);
          }}
          onContextMenu={(e) => {
            if (view !== 'explorer') return;
            e.preventDefault();
            openTreeMenu(e, [
              { label: '新建文件', icon: '📄', onClick: () => newFile(projectRoot) },
              { label: '新建文件夹', icon: '📁', onClick: () => newFolder(projectRoot) },
              { label: '上传文件', icon: '⬆️', onClick: () => pickUpload(projectRoot) },
              { label: '粘贴到项目根目录', icon: '📥', disabled: !clipboardEntry || !canPasteInto(projectRoot), onClick: () => pasteTo(projectRoot) },
              { divider: true },
              { label: '刷新', icon: '🔄', onClick: refreshRoot },
            ]);
          }}
        >
          {view === 'search' ? (
            <div style={{ padding: '0 8px 8px' }}>
              {searching && <div style={{ color: '#888', fontSize: 12, padding: '8px 0' }}>搜索中...</div>}
              {!searching && search.trim() && searchResults.length === 0 && <div style={{ color: '#888', fontSize: 12, padding: '8px 0' }}>没有匹配结果</div>}
              {!search.trim() && <div style={{ color: '#777', fontSize: 12, padding: '8px 0', lineHeight: 1.5 }}>输入关键词后按 Enter，可搜索项目中的文件名和文本内容。</div>}
              {searchResults.map((hit, index) => (
                <button key={`${hit.meta.uuid}:${hit.line}:${index}`} onClick={() => hit.meta.type === 'directory' ? toggleDir(hit.meta) : openFile(hit.meta)}
                  style={{ width: '100%', textAlign: 'left', border: 'none', background: 'transparent', color: '#d4d4d4', padding: '6px 4px', borderRadius: 3, cursor: 'pointer', display: 'block' }}>
                  <div style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hit.meta.name}{hit.line ? `:${hit.line}` : ''}</div>
                  <div style={{ fontSize: 10, color: '#858585', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hit.path}</div>
                  <div style={{ fontSize: 11, color: '#bdbdbd', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{hit.preview}</div>
                </button>
              ))}
            </div>
          ) : rootItems.map(item => renderNode(item, 0))}
        </div>
      </div>

      {/* Editor area */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {/* Tabs row: scrollable tab strip + sticky run/toggle buttons */}
        <div style={{ display: 'flex', background: '#252526', borderBottom: '1px solid #1e1e1e', flexShrink: 0 }}>
          <div style={{ flex: 1, display: 'flex', overflowX: 'auto', overflowY: 'hidden' }}>
            {tabs.map(tab => (
              <div key={tab.uuid} onClick={() => setActiveUuid(tab.uuid)}
                style={{
                  display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px',
                  cursor: 'pointer', fontSize: 12, flexShrink: 0,
                  background: tab.uuid === activeUuid ? '#1e1e1e' : '#2d2d2d',
                  color: tab.uuid === activeUuid ? 'white' : '#999',
                  borderRight: '1px solid #1e1e1e',
                  borderTop: tab.uuid === activeUuid ? '1px solid #007acc' : '1px solid transparent',
                }}>
                <FileText size={12} color="#75beff" />
                <span style={{ whiteSpace: 'nowrap' }}>{tab.dirty ? '● ' : ''}{tab.name}</span>
                <X size={14} onClick={(e) => { e.stopPropagation(); closeTab(tab.uuid); }}
                  style={{ marginLeft: 6, opacity: 0.6 }} />
              </div>
            ))}
          </div>
          <button onClick={saveAll} disabled={!tabs.some((tab) => tab.dirty)} title="保存全部"
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: '#2d2d2d', color: tabs.some((tab) => tab.dirty) ? '#ddd' : '#666', border: 'none', cursor: tabs.some((tab) => tab.dirty) ? 'pointer' : 'not-allowed', fontSize: 12 }}>
            <Save size={12} /> 全部
          </button>
          <button onClick={downloadActive} disabled={!active} title="下载当前文件"
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: '#2d2d2d', color: active ? '#ddd' : '#666', border: 'none', cursor: active ? 'pointer' : 'not-allowed', fontSize: 12 }}>
            <Download size={12} /> 下载
          </button>
          <button onClick={formatActive} disabled={!active} title="格式化 JSON"
            style={{ padding: '4px 10px', background: '#2d2d2d', color: active ? '#ddd' : '#666', border: 'none', cursor: active ? 'pointer' : 'not-allowed', fontSize: 12 }}>
            格式化
          </button>
          <button onClick={() => setWordWrap((value) => !value)} title="切换自动换行"
            style={{ padding: '4px 10px', background: wordWrap ? '#094771' : '#2d2d2d', color: '#ddd', border: 'none', cursor: 'pointer', fontSize: 12 }}>
            换行
          </button>
          <select value={editorFontSize} onChange={(event) => setEditorFontSize(Number(event.target.value))}
            title="字号" style={{ background: '#2d2d2d', color: '#ddd', border: 'none', fontSize: 12, padding: '0 4px' }}>
            {[12, 13, 14, 16, 18, 20].map((size) => <option key={size} value={size}>{size}px</option>)}
          </select>
          <button onClick={runActive} disabled={!canRun || running} title={canRun ? '运行当前文件 (HTML / JS / TS / Python / Go)' : '当前语言不支持运行'}
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 12px', background: canRun ? '#16825d' : '#2d2d2d', color: canRun ? 'white' : '#666', border: 'none', cursor: canRun && !running ? 'pointer' : 'not-allowed', fontSize: 12, flexShrink: 0 }}>
            <Play size={12} /> {running ? '运行中…' : '运行'}
          </button>
          <button onClick={() => setOutputOpen(o => !o)} title="切换输出面板"
            style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 10px', background: '#2d2d2d', color: '#bbb', border: 'none', cursor: 'pointer', fontSize: 12 }}>
            <SquareTerminal size={12} /> 面板
          </button>
        </div>

        {/* Editor */}
        <div style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
          {active ? (
            <Editor
              theme="vs-dark"
              language={active.language}
              value={active.content}
              onChange={(v) => {
                setTabs(t => t.map(x => x.uuid === active.uuid ? { ...x, content: v ?? '', dirty: true } : x));
              }}
              onMount={(editor, monaco) => {
                editorRef.current = editor;
                // Register a Run action on the Monaco context menu so users
                // can right-click inside the editor to execute the file.
                try {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (editor as any).addAction({
                    id: 'pageos.run',
                    label: '▶ 运行当前文件 (PageOS)',
                    contextMenuGroupId: 'navigation',
                    contextMenuOrder: 1.5,
                    keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.F5],
                    run: () => {
                      // Use the latest tab info via state at click time
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      const cur = (editor as any).getModel?.()?.getValue?.() ?? '';
                      runCode(active.language, cur, active.name);
                    },
                  });
                } catch { /* monaco missing addAction in some embed builds */ }
              }}
              options={{
                fontSize: editorFontSize, minimap: { enabled: true }, scrollBeyondLastLine: false,
                wordWrap: wordWrap ? 'on' : 'off', tabSize: 2, automaticLayout: true,
              }}
            />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#666', flexDirection: 'column', gap: 12 }}>
              <Files size={64} strokeWidth={1} />
              <div>从左侧资源管理器中选择一个文件以打开</div>
              <div style={{ fontSize: 11, color: '#444' }}>提示：Ctrl+S 保存当前文件、点击右上角▶ 运行 HTML/JS</div>
            </div>
          )}
          </div>
          {outputOpen && (
            <div style={{ borderTop: '1px solid #2d2d2d', background: '#1e1e1e', display: 'flex', flexDirection: 'column', height: outputHeight, flexShrink: 0 }}>
              {/* Drag handle to resize the output panel vertically. Wider hit
                  area (8px) so it's easy to grab. */}
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  const startY = e.clientY;
                  const startH = outputHeight;
                  let latest = startH;
                  const onMove = (mv: MouseEvent) => {
                    latest = Math.max(80, Math.min(800, startH + (startY - mv.clientY)));
                    setOutputHeight(latest);
                  };
                  const onUp = () => {
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                    try { localStorage.setItem('pageos:vscode:outputH', String(latest)); } catch { /* ignore */ }
                  };
                  window.addEventListener('mousemove', onMove);
                  window.addEventListener('mouseup', onUp);
                }}
                style={{
                  height: 8, cursor: 'ns-resize',
                  background: 'linear-gradient(#2d2d2d, #1e1e1e)',
                  borderTop: '1px solid #3a3a3a',
                  borderBottom: '1px solid #3a3a3a',
                  flexShrink: 0,
                }}
                title="拖动以调整输出面板高度"
              />
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px', background: '#252526', fontSize: 11, color: '#bbb' }}>
                <SquareTerminal size={12} /><span style={{ flex: 1 }}>{runMode === 'preview' ? '预览' : '控制台'}</span>
                <span style={{ color: '#666', fontSize: 10 }}>{outputHeight}px · 拖动顶部边缘可调整高度</span>
                <button onClick={() => setOutputLogs([])} style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer', fontSize: 11 }}>清空</button>
                <button onClick={() => { setOutputOpen(false); setPreviewSrc(''); }} style={{ background: 'none', border: 'none', color: '#bbb', cursor: 'pointer' }}><X size={12} /></button>
              </div>
              {runMode === 'preview' && previewSrc ? (
                <iframe title="vscode-preview" sandbox="allow-scripts allow-modals allow-forms" srcDoc={previewSrc} style={{ flex: 1, border: 'none', background: 'white' }} />
              ) : (
                <>
                  {previewSrc && runMode === 'console' && (
                    <iframe title="vscode-runner" sandbox="allow-scripts" srcDoc={previewSrc} style={{ display: 'none' }} />
                  )}
                  <div style={{ flex: 1, overflow: 'auto', padding: '6px 10px', fontFamily: 'Consolas, monospace', fontSize: 12 }}>
                    {outputLogs.length === 0 && <div style={{ color: '#666' }}>等待运行输出…</div>}
                    {outputLogs.map((l, i) => (
                      <div key={i} style={{ color: l.kind === 'error' ? '#f48771' : l.kind === 'warn' ? '#dcdcaa' : '#d4d4d4', whiteSpace: 'pre-wrap' }}>
                        {l.text}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Status bar */}
        <div style={{ height: 22, background: '#007acc', color: 'white', fontSize: 11, display: 'flex', alignItems: 'center', padding: '0 12px', gap: 16 }}>
          <span>PageOS VS Code</span>
          {active && (<>
            <span>{active.language}</span>
            <span>{active.dirty ? '未保存' : '已保存'}</span>
            <button onClick={saveActive} style={{ background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
              <Save size={11} /> 保存 (Ctrl+S)
            </button>
          </>)}
          <div style={{ flex: 1 }} />
          <span>UTF-8</span>
        </div>
      </div>
      {treeMenu && <ContextMenu x={treeMenu.x} y={treeMenu.y} items={treeMenu.items} onClose={closeTreeMenu} />}
    </div>
    </>
  );
};

const ProjectPicker: React.FC<{
  defaultPath: string;
  onConfirm: (path: string) => void;
  onCancel: () => void;
}> = ({ defaultPath, onConfirm, onCancel }) => {
  const [path, setPath] = useState(defaultPath);
  return (
    <div style={{
      position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.55)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50,
    }}>
      <div style={{
        background: '#252526', border: '1px solid #444', borderRadius: 8,
        padding: 20, width: 420, color: '#ddd', fontFamily: "'Segoe UI', system-ui",
      }}>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 6 }}>新建/打开项目</div>
        <div style={{ fontSize: 12, color: '#999', marginBottom: 12 }}>
          首次启动 VS Code，请选择一个项目目录。下次打开将默认进入此目录。
        </div>
        <label style={{ fontSize: 12, color: '#bbb', display: 'block', marginBottom: 4 }}>项目路径</label>
        <input
          autoFocus
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onConfirm(path); if (e.key === 'Escape') onCancel(); }}
          style={{
            width: '100%', boxSizing: 'border-box', padding: '6px 10px',
            background: '#1e1e1e', border: '1px solid #444', borderRadius: 4,
            color: '#ddd', fontSize: 13, fontFamily: 'monospace',
          }}
        />
        <div style={{ fontSize: 11, color: '#777', marginTop: 6 }}>不存在时将自动创建。</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button onClick={onCancel} style={{
            padding: '6px 14px', background: 'transparent', border: '1px solid #555',
            borderRadius: 4, color: '#ddd', cursor: 'pointer', fontSize: 12,
          }}>跳过</button>
          <button onClick={() => onConfirm(path)} style={{
            padding: '6px 14px', background: '#0e639c', border: 'none',
            borderRadius: 4, color: 'white', cursor: 'pointer', fontSize: 12,
          }}>确认</button>
        </div>
      </div>
    </div>
  );
};
