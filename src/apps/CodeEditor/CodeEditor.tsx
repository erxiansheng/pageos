import { registerAppTools } from '@/lib/assistantAppTools';
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import { Code2, FilePlus2, Folder, Download, Play, Square, Terminal, X } from 'lucide-react';
import './monaco';
import './code-editor.css';
import { codeLanguage } from '@/lib/codeFiles';
import { fsApi } from '@/api/fs.api';
import { fsBus } from '@/lib/fsBus';
import { modal } from '@/components/Modal/Modal';
import { useSystemStore } from '@/store/system.store';
import { contentToArrayBuffer, downloadBlob } from '@/lib/officeFiles';
import type { AppProps, CodeRunResult } from '@/types/app.types';
import type { FSMeta } from '@/types/fs.types';

type OpenFile = { uuid: string; name: string; content: string };
const isText = (file: FSMeta) => file.mimeType.startsWith('text/') ||
  ['application/json', 'application/javascript', 'application/xml'].includes(file.mimeType) ||
  codeLanguage(file.name) !== 'plaintext' || /\.(txt|log|ini|conf)$/i.test(file.name);

export function CodeEditor({ windowId, initialFile, assistantRun, assistantRunSignal, onAssistantRunResult }: AppProps) {
  const assistantEdit = useRef(false);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<monaco.editor.IStandaloneCodeEditor>(null);
  const models = useRef(new Map<string, monaco.editor.ITextModel>());
  const instanceId = useId();
  const runResult = useRef<(result: CodeRunResult) => void>(undefined);
  const worker = useRef<Worker | null>(null);
  const deadline = useRef<number>(undefined);
  const [output, setOutput] = useState<string>();
  const [running, setRunning] = useState(false);
  const [tabs, setTabs] = useState<OpenFile[]>([]);
  const [activeId, setActiveId] = useState<string>();
  const [folder, setFolder] = useState('/Documents');
  const [items, setItems] = useState<FSMeta[]>([]);
  const [status, setStatus] = useState('');
  const theme = useSystemStore(state => state.settings.theme);
  const active = tabs.find(file => file.uuid === activeId);
  const language = active ? codeLanguage(active.name) : 'plaintext';
  const canRun = language === 'javascript' || language === 'python';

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
    const instance = monaco.editor.create(host.current, {
      model: null, automaticLayout: true, fontSize: 14, lineHeight: 22, glyphMargin: false,
      minimap: { enabled: false }, padding: { top: 10 }, renderWhitespace: 'selection',
      scrollBeyondLastLine: false, bracketPairColorization: { enabled: true },
    });
    editor.current = instance;
    const storedModels = models.current;
    return () => {
      instance.dispose();
      storedModels.forEach(model => model.dispose());
      storedModels.clear();
      editor.current = null;
      worker.current?.terminate();
      runResult.current?.({ ok: false, output: '代码工作台已关闭。' });
      runResult.current = undefined;
      window.clearTimeout(deadline.current);
    };
  }, []);

  useEffect(() => {
    monaco.editor.setTheme(theme === 'dark' ? 'vs-dark' : 'vs');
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
      instance.setModel(null);
      return;
    }
    let model = models.current.get(active.uuid);
    if (!model) {
      const uuid = active.uuid;
      const uri = monaco.Uri.from({ scheme: 'dasbos', path: `/${instanceId}/${uuid}/${active.name}` });
      model = monaco.editor.createModel(active.content, codeLanguage(active.name), uri);
      model.updateOptions({ tabSize: codeLanguage(active.name) === 'python' ? 4 : 2, insertSpaces: true });
      const fileModel = model;
      model.onDidChangeContent(() => {
        if (assistantEdit.current) return;
        void fsApi.write(uuid, fileModel.getValue()).then(ok => setStatus(ok ? '已保存到本机' : '文件已移动或删除'))
          .catch(() => setStatus('保存失败，请检查浏览器存储空间'));
      });
      models.current.set(uuid, model);
    }
    instance.setModel(model);
    instance.layout();
    instance.focus();
  }, [active, instanceId]);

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
    const model = models.current.get(uuid);
    if (model === editor.current?.getModel()) editor.current?.setModel(null);
    model?.dispose();
    models.current.delete(uuid);
    setTabs(updated);
  }

  function stopRun(message: string) {
    worker.current?.terminate();
    worker.current = null;
    window.clearTimeout(deadline.current);
    setRunning(false);
    setOutput(text => (text ?? '') + message);
    runResult.current?.({ ok: false, output: message });
    runResult.current = undefined;
  }

  function runFile(report?: (result: CodeRunResult) => void) {
    const code = editor.current?.getModel()?.getValue();
    if (code === undefined || (language !== 'python' && language !== 'javascript') || running) return;

    let runtime: Worker;
    try {
      runtime = worker.current ?? new Worker(new URL('./runtime.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      report?.({ ok: false, output: '运行时加载失败。' });
      setOutput('运行时加载失败。');
      return;
    }
    runResult.current = report;
    let transcript = '';
    worker.current = runtime;
    setRunning(true);
    setOutput('');
    function onMessage({ data }: MessageEvent) {
      if (data.type === 'output' || data.type === 'error' || data.type === 'unavailable') {
        transcript = (transcript + String(data.text).slice(0, 4_000) + '\n').slice(-4_000);
        setOutput(text => (text ?? '').length > 65_536 ? text : (text ?? '') + String(data.text).slice(0, 65_536) + '\n');
      }
      if (data.type !== 'output') {
        runtime.removeEventListener('message', onMessage);
        runtime.removeEventListener('error', onError);
        window.clearTimeout(deadline.current);
        setRunning(false);
        runResult.current?.({ ok: data.type === 'done', output: transcript.trim(), programError: data.type === 'error' });
        runResult.current = undefined;
        if (data.type !== 'done') {
          runtime.terminate();
          worker.current = null;
        }
      }
    }
    function onError() { stopRun('运行时加载失败，请检查本机离线资源。'); }
    runtime.addEventListener('message', onMessage);
    runtime.addEventListener('error', onError, { once: true });
    deadline.current = window.setTimeout(() => stopRun('运行超时，已停止。'), 45_000);
    runtime.postMessage({ language, code });
  }

  const retryCode = useEffectEvent(async (input: unknown, signal: AbortSignal) => {
    const request = input as { uuid: string; expected: string; code: string };
    const model = editor.current?.getModel();
    signal.throwIfAborted();
    if (!model || active?.uuid !== request.uuid || model.getValue() !== request.expected || running) {
      throw new Error('代码或当前标签已被改动，已保留你的编辑。');
    }
    assistantEdit.current = true;
    try { model.setValue(request.code); }
    finally { assistantEdit.current = false; }
    if (!await fsApi.write(request.uuid, request.code)) throw new Error('代码文件已移动或删除。');
    signal.throwIfAborted();
    if (editor.current?.getModel() !== model || model.getValue() !== request.code) {
      throw new Error('代码或当前标签已被改动，已保留你的编辑。');
    }
    setStatus('已保存到本机');
    return new Promise<CodeRunResult>(resolve => {
      const abort = () => stopRun('已从 AI 助手停止运行。');
      signal.addEventListener('abort', abort, { once: true });
      runFile(result => {
        signal.removeEventListener('abort', abort);
        resolve(result);
      });
    });
  });
  useEffect(() => registerAppTools(windowId, { 'code.retry': (input, signal) => retryCode(input, signal) }), [windowId]);

  const runApprovedFile = useEffectEvent(() => {
    const signal = assistantRunSignal;
    if (signal?.aborted) return;
    const abort = () => stopRun('已从 AI 助手停止运行。');
    signal?.addEventListener('abort', abort, { once: true });
    runFile(result => {
      signal?.removeEventListener('abort', abort);
      onAssistantRunResult?.(result);
    });
  });
  const ranApprovedFile = useRef<string>(undefined);
  useEffect(() => {
    if (!assistantRun || !initialFile || active?.uuid !== initialFile.uuid || ranApprovedFile.current === initialFile.uuid) return;
    const frame = requestAnimationFrame(() => {
      if (editor.current?.getModel()?.getValue() !== initialFile.content) {
        onAssistantRunResult?.({ ok: false, output: '代码在运行前已变更。' });
        return;
      }
      ranApprovedFile.current = initialFile.uuid;
      runApprovedFile();
    });
    return () => cancelAnimationFrame(frame);
  }, [active?.uuid, assistantRun, initialFile, onAssistantRunResult]);

  return (
    <div className="code-editor">
      <div className="code-editor-toolbar">
        <button className="code-main-action" type="button" onClick={() => void create().catch(() => setStatus('无法创建本机文件'))}><FilePlus2 size={15} />新建文件</button>
        <button type="button" disabled={!active} onClick={() => {
          if (active) downloadBlob(new Blob([editor.current?.getValue() ?? active.content], { type: 'text/plain' }), active.name);
        }}><Download size={15} />下载</button>
        {running ? <button type="button" onClick={() => stopRun('已停止运行。')}><Square size={14} />停止运行</button>
          : <button className="code-run-action" type="button" disabled={!canRun} title={canRun ? '在本机运行此文件' : '可运行 JavaScript 和 Python 文件'} onClick={() => runFile()}><Play size={15} />运行</button>}
      </div>
      <div className="code-editor-layout">
        <aside aria-label="本机文件">
          <strong className="code-folder" title={folder}><Folder size={15} /><span>{folder}</span></strong>
          {folder !== '/' && <button type="button" onClick={() => setFolder(folder.slice(0, folder.lastIndexOf('/')) || '/')}>上一级</button>}
          {items.filter(item => item.type === 'directory' || isText(item)).map(item => (
            <button key={item.uuid} type="button" title={item.name} onClick={() => item.type === 'directory'
              ? setFolder(`${folder === '/' ? '' : folder}/${item.name}`)
              : void openFile(item).catch(() => setStatus('无法打开本机文件'))}>
              {item.type === 'directory' ? <Folder size={14} /> : <Code2 size={14} />}<span>{item.name}</span>
            </button>
          ))}
        </aside>
        <div className="code-editor-workspace">
          <div className="code-editor-tabs">
            {tabs.map(file => <div key={file.uuid} className={activeId === file.uuid ? 'active' : ''}>
              <button type="button" onClick={() => setActiveId(file.uuid)}>{file.name}</button>
              <button type="button" onClick={() => closeTab(file.uuid)} aria-label={`关闭 ${file.name}`}><X size={13} /></button>
            </div>)}
          </div>
          {!active && <div className="code-editor-empty"><Code2 size={36} strokeWidth={1.4} />打开文件，或新建一个代码文件</div>}
          <div ref={host} className="code-editor-surface" hidden={!active} />
          {output !== undefined && <section className="code-output" aria-label="运行输出">
            <div><Terminal size={14} /><strong>输出</strong><button type="button" disabled={running} aria-label="关闭输出" onClick={() => setOutput(undefined)}><X size={14} /></button></div>
            <pre aria-live="polite">{output || (running ? '正在运行…' : '运行完成，暂无输出。')}</pre>
          </section>}
        </div>
      </div>
      <footer className="code-editor-status"><span role="status">{status}</span>{active && <span>{language === 'plaintext' ? '纯文本' : language}</span>}</footer>
    </div>
  );
}

async function readText(content: string) {
  return content.startsWith('data:') ? new TextDecoder().decode(await contentToArrayBuffer(content)) : content;
}
