import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppWindow, ArrowUp, Check, Code2, Copy, PanelRightClose, Plus, Settings2, Sparkles, Square, Wrench } from 'lucide-react';
import { useWindowStore } from '@/store/window.store';
import type { AppProps } from '@/types/app.types';
import { aiApi, type ChatMessage } from '@/api/ai.api';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { useOpenApp } from '@/hooks/useOpenApp';
import { actionSchema, applyAssistantAction, assistantPrompt, codeRequest, describeAction, explicitAppActions, readActions, readGeneratedCode, requestUrlAction, visibleReply, wantsAppAction, type AssistantAction, type CodeAction } from './assistantActions';
import { localChat, startLocalAssistant, type LocalAssistant } from './localAssistant';
import { inlineSheet, parseSheet, sheetPrompt, sheetSchema, wantsSheet } from './sheetWorkflow';
import { AssistantSelect } from './AssistantSelect';
import { inlineMindMap, mindMapPrompt, mindMapSchema, parseMindMap, wantsMindMap } from './mindMapWorkflow';
import './ai-chat.css';

const CHAT_KEY = 'dasbos:assistant-chat';
const PERMISSION_KEY = 'dasbos:assistant-execution';
const providers = [
  { value: 'openai', label: 'OpenAI' },
  { value: 'cloudflare', label: 'Cloudflare AI' },
  { value: 'gemini', label: 'Google Gemini' },
  { value: 'custom', label: '自定义 (OpenAI 兼容)' },
] as const;
type Permission = 'confirm' | 'full';

function savedChat(): ChatMessage[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null');
    if (Array.isArray(data)) return data.filter(item =>
      (item?.role === 'user' || item?.role === 'assistant') && typeof item.content === 'string')
      .map(item => item.role === 'assistant' ? { ...item, content: visibleReply(item.content) } : item)
      .filter(item => item.content);
  } catch { /* start with an empty conversation */ }
  return [];
}

function ChatBubble({ message }: { message: ChatMessage }) {
  const body = useRef<HTMLDivElement>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'selected'>('idle');

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = setTimeout(() => setCopyState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [copyState]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopyState('copied');
    } catch {
      const selection = window.getSelection();
      if (!body.current || !selection) return;
      const range = document.createRange();
      range.selectNodeContents(body.current);
      selection.removeAllRanges();
      selection.addRange(range);
      setCopyState('selected');
    }
  }

  const label = copyState === 'copied' ? '已复制' : copyState === 'selected' ? '已选中文本，请按 ⌘C 或 Ctrl+C' : '复制消息';
  return <div className={`assistant-bubble ${message.role}`}>
    <div ref={body}>{message.content}</div>
    <button className="assistant-copy" type="button" aria-label={label} title={label} onClick={() => void copy()}>
      {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
    </button>
    <span className="sr-only" role="status">{copyState === 'idle' ? '' : label}</span>
  </div>;
}

export const AIChat: React.FC<AppProps> = ({ windowId }) => {
  const { settings, setSettings } = useSystemStore();
  const { isAuthenticated, openLogin } = useAuthStore();
  const openApp = useOpenApp();
  const [messages, setMessages] = useState(savedChat);
  const [input, setInput] = useState('');
  const [permission, setPermission] = useState<Permission>(() => {
    try { return sessionStorage.getItem(PERMISSION_KEY) === 'full' ? 'full' : 'confirm'; }
    catch { return 'confirm'; }
  });
  const composer = useRef<HTMLTextAreaElement>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [progress, setProgress] = useState<number>();
  const [backend, setBackend] = useState<'GPU' | 'CPU'>();
  const [steps, setSteps] = useState<{ id: number; label: string; state: 'running' | 'done' | 'error'; detail?: string }[]>([]);
  const sequence = useRef(0);
  const [actions, setActions] = useState<AssistantAction[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const engine = useRef<LocalAssistant>(null);
  const task = useRef<AbortController>(null);
  const local = settings.aiMode === 'local';

  useEffect(() => {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-100))); } catch { /* browser storage unavailable */ }
  }, [messages]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages, streaming, actions, steps]);
  useEffect(() => () => {
    task.current?.abort();
    void engine.current?.engine.exit().catch(() => {});
  }, []);

  useLayoutEffect(() => {
    const element = composer.current;
    if (!element) return;
    element.style.height = '0px';
    element.style.height = element.scrollHeight + 'px';
  }, [input, showConfig]);

  async function connect(signal: AbortSignal, forceCPU = false) {
    if (engine.current) return engine.current;
    setStatus('正在缓存 MiniCPM5‑1B…');
    const result = await startLocalAssistant((loaded, total, initializing) => {
      setProgress(loaded / total);
      if (initializing) setStatus('正在启动本机模型…');
    }, signal, forceCPU);
    engine.current = result;
    setBackend(result.backend);
    setStatus('MiniCPM5‑1B 已连接，可以离线使用。');
    return result;
  }

  async function work(callback: (signal: AbortSignal) => Promise<void>) {
    if (task.current || busy) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setStatus('');
    try {
      await callback(controller.signal);
    } catch (err) {
      setStatus(controller.signal.aborted ? '已停止。下载完成的分片会保留。' : err instanceof Error ? err.message : '操作失败。');
    } finally {
      task.current = null;
      setBusy(false);
      setProgress(undefined);
      setStreaming('');
    }
  }

  async function generate(context: ChatMessage[], signal: AbortSignal, format?: 'code' | object) {
    async function collect(session?: LocalAssistant) {
      const stream = session ? localChat(session, context, signal, format) : aiApi.chatStream(context, settings, signal);
      setStatus(format ? '正在准备工具操作…' : '正在生成回复…');
      let answer = '';
      for await (const piece of stream) {
        answer += piece;
        if (!format && !/^[{[<]/.test(answer.trimStart())) setStreaming(visibleReply(answer));
      }
      signal.throwIfAborted();
      return answer.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    }
    if (!local) return collect();
    const session = await connect(signal);
    try { return await collect(session); }
    catch (error) {
      if (session.backend !== 'GPU' || signal.aborted) throw error;
      await session.engine.exit().catch(() => {});
      engine.current = null;
      setStreaming('');
      return collect(await connect(signal, true));
    }
  }

  async function repairCode(action: CodeAction, error: string, signal: AbortSignal, request: string, attempt: number) {
    const diagnostic = error.split('\n').filter(Boolean).slice(-5).join('\n');
    const language = action.name.toLowerCase().endsWith('.py') ? 'Python' : 'JavaScript';
    const answer = await generate([
      { role: 'system', content: `修复这段程序。You fix executable ${language}. Return only a JSON object whose only field is "code". The code must contain only executable source: no Markdown, comments, docstrings, or explanations. Preserve the requested algorithm and output.` },
      { role: 'user', content: `要求：${request.slice(0, 500)}\n报错：\n${diagnostic}\n${attempt === 1 ?
        '修复此程序的语法和报错：\n' + action.code.slice(0, 4000) :
        '请按要求重新从头写一个短小的完整程序，避免重复上一版报错。'}` },
    ], signal, 'code');
    const corrected = readGeneratedCode(answer);
    return corrected && corrected.length <= 24_000 ? corrected : undefined;
  }

  async function perform(pending: AssistantAction[], signal: AbortSignal, request?: string) {
    const results: string[] = [];
    for (const action of pending) {
      const actionId = ++sequence.current;
      const report = (label: string, state: 'running' | 'done' | 'error', detail?: string) => {
        setSteps(current => {
          const step = { id: actionId, label, state, detail };
          return current.some(item => item.id === actionId && item.label === label)
            ? current.map(item => item.id === actionId && item.label === label ? step : item) : [...current, step];
        });
      };
      signal.throwIfAborted();
      try {
        if (action.type === 'code' && action.run) setStatus('等待代码工作台返回执行结果…');
        if (action.type !== 'sheet') report(describeAction(action), 'running');
        const result = await applyAssistantAction(action, openApp, signal, report, (code, error, signal, attempt) =>
          repairCode(code, error, signal, request ?? messages.findLast(message => message.role === 'user')?.content ?? '', attempt));
        if (action.type !== 'sheet') report(describeAction(action), typeof result === 'string' || result.ok ? 'done' : 'error',
          typeof result === 'string' ? result : result.output.slice(0, 240));
        if (typeof result === 'string') results.push(action.type === 'sheet' ? '✓ 已保存到文档 / ' + result :
          action.type === 'mindmap' ? '✓ 思维导图已保存到本机 · ' + result :
          action.type === 'request-url' ? '✓ 请求地址已更新，可在接口调试里手动发送。\n' + result : '✓ ' + describeAction(action));
        else results.push((result.ok ? '✓ 已运行' : '运行失败') + ' · ' + result.fileName +
          '\n' + (result.output || '运行完成，暂无输出。'));
      } catch (err) {
        if (action.type !== 'sheet') report(describeAction(action), 'error', err instanceof Error ? err.message : '操作失败');
        results.push(`${describeAction(action)} · ${err instanceof Error ? err.message : '操作失败'}`);
      }
    }
    signal.throwIfAborted();
    setStatus('');
    setMessages(current => [...current, { role: 'assistant', content: results.join('\n') }]);
  }

  async function send(value = input) {
    const text = value.trim();
    if (!text || busy || task.current) return;
    const request = requestUrlAction(text);
    const mindMap = !request && wantsMindMap(text);
    const sheet = !request && !mindMap && wantsSheet(text);
    const incompleteCode = /^(?:请(?:帮我)?|帮我)?\s*(?:用\s*)?(?:python|javascript|js)\s*(?:写|编写|生成)(?:个|一段)?(?:代码|脚本|程序)?[。！!]?$/i.test(text);
    if (sheet && /(?:当前|现有|这张|原有).{0,6}(?:表格|工作簿|工作表)|打开.{0,30}\.xlsx/iu.test(text)) {
      setStatus('当前表格工具可新建并填写工作簿。请选择新建工作簿，以免修改已有文件。');
      return;
    }
    let inline;
    try { inline = sheet ? inlineSheet(text) : mindMap ? inlineMindMap(text) : undefined; }
    catch (err) { setStatus(err instanceof Error ? err.message : '表格指令无效'); return; }
    const direct = sheet || mindMap ? [] : explicitAppActions(text);
    if (!inline && !direct.length && !request && !incompleteCode && !local) {
      if (!settings.aiApiKey || !settings.aiModel) { setShowConfig(true); return; }
      if (!isAuthenticated) { openLogin(); return; }
    }
    const updated: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(updated);
    setInput('');
    setActions([]);
    setSteps([]);
    if (request || incompleteCode) {
      setStatus('');
      if (request === 'missing-url' || incompleteCode) {
        setMessages([...updated, { role: 'assistant', content: incompleteCode ?
          '想让程序完成什么任务？例如：用 Python 打印 1 到 10，然后运行。' :
          '你想把请求地址改成哪个 URL？例如：https://www.baidu.com/' }]);
      } else if (request) {
        if (permission === 'full') await work(signal => perform([request], signal));
        else setActions([request]);
      }
      return;
    }
    if (inline) {
      if (permission === 'full') await work(signal => perform([inline], signal));
      else { setActions([inline]); setStatus(''); }
      return;
    }
    if (direct.length) {
      if (permission === 'full' || direct.every(action => action.type === 'open' || action.type === 'focus')) {
        await work(signal => perform(direct, signal));
      } else {
        setActions(direct);
      }
      return;
    }

    const code = !sheet && !mindMap && codeRequest(text);
    const plan = !sheet && !mindMap && !code && wantsAppAction(text);
    await work(async signal => {
      const context: ChatMessage[] = sheet ? [
        { role: 'system', content: sheetPrompt }, { role: 'user', content: text },
      ] : mindMap ? [
        { role: 'system', content: mindMapPrompt }, { role: 'user', content: text },
      ] : code ? [
        { role: 'system', content: `你编写可直接运行的${code.name.toLowerCase().endsWith('.py') ? ' Python ' : ' JavaScript '}程序。输出仅含 code 字段的 JSON 对象。The code field must contain only executable source. No Markdown fences, file names, comments, docstrings, explanations or other prose. When the user asks for output, include top-level runnable example input and print the result. A function definition by itself is incomplete.` },
        { role: 'user', content: text.replace(/^(?:请\s*)?(?:打开|启动)\s*(?:代码工作台|代码编辑器|VS\s*Code)[，,。\s]*/i, '').replace(/(?:文件名(?:叫|为|是)?|命名为|保存为|named|filename)\s*[^\s，。！？,;]+/gi, '') },
      ] : [{ role: 'system', content: assistantPrompt(plan) },
        ...(plan ? [updated.at(-1)!] : updated.slice(local ? -4 : -30).map(message =>
          local ? { ...message, content: message.content.slice(0, 950) } : message))];

      const format = sheet ? sheetSchema : mindMap ? mindMapSchema : code ? 'code' : plan ? actionSchema : undefined;
      const content = await generate(context, signal, format);
      let mapPlan;
      if (mindMap) {
        try { mapPlan = parseMindMap(content); }
        catch {
          setStatus('正在补齐导图主题和分支…');
          mapPlan = parseMindMap(await generate([
            ...context,
            { role: 'user', content: '请重新输出完整的 JSON，保留我的主题，至少写出两个不同的一级分支。' },
          ], signal, mindMapSchema));
        }
      }
      const program = code && readGeneratedCode(content);
      const pending: AssistantAction[] = sheet ? [parseSheet(content)] : mapPlan ? [mapPlan] : code && program && program.length <= 24_000 ? [{ ...code, code: program }] :
        plan ? readActions(content) : [];
      const reply = pending.length ? (code ? '代码已生成。检查后可以在代码工作台运行。' : '请确认要执行的应用操作。') :
        code ? '这次没有生成完整程序。请补充语言和预期输出后重试。' :
        plan ? '没有识别到对应的应用。可以用应用库中的名称重试。' :
        visibleReply(content) || '没有收到可显示的回复，请重试。';
      if (pending.length && permission === 'full') {
        await perform(pending, signal, text);
      } else {
        setMessages([...updated, { role: 'assistant', content: reply }]);
        setActions(pending);
        setStatus('');
      }
    });
  }

  function applyActions() {
    const pending = actions;
    setActions([]);
    void work(signal => perform(pending, signal));
  }

  function changePermission(next: Permission) {
    setPermission(next);
    try { sessionStorage.setItem(PERMISSION_KEY, next); } catch { /* still applies to this panel */ }
    if (next === 'full' && actions.length) applyActions();
  }

  const hide = () => useWindowStore.getState().minimizeWindow(windowId);
  const backendLabel = backend === 'GPU' ? 'WebGPU 加速' : backend;
  const modelLabel = local ? ('MiniCPM5‑1B' + (backendLabel ? ' · ' + backendLabel : ' · 待加载')) :
    settings.aiApiKey ? settings.aiModel + ' · API' : '请选择模型';
  const modelDetail = local && backend === 'GPU' ? '通过浏览器 WebGPU 加速。集成显卡也可以提供 GPU 加速。' : modelLabel;

  function changeModel(mode: 'local' | 'api') {
    setStatus('');
    if (mode === 'api') {
      if (settings.aiApiKey && settings.aiModel) setSettings({ aiMode: 'api' });
      else setShowConfig(true);
      return;
    }
    setSettings({ aiMode: 'local' });
    void work(async signal => {
      await connect(signal);
      setStatus('MiniCPM5‑1B 已连接，可以离线使用。');
    });
  }
  const tools = [
    { icon: Code2, label: '打开代码编辑器' },
    { icon: AppWindow, label: '打开表格' },
    { icon: AppWindow, label: '新建表格，A1=合计，A2=2，A3=3，A4==SUM(A2:A3)' },
    { icon: Code2, label: '写个 Python 程序计算 1 到 100 的和并运行' },
  ];

  return (
    <div className="dasbos-assistant">
      <header className="assistant-toolbar">
        <span className="assistant-mark"><Sparkles size={17} /></span>
        <div className="assistant-title"><strong>大聪明OS 助手</strong><small title={modelDetail}>{modelLabel}</small></div>
        <button type="button" aria-label="新对话" title="新对话" disabled={busy || !messages.length} onClick={() => {
          setMessages([]); setActions([]); setSteps([]); setStatus(''); setInput(''); setShowConfig(false);
        }}><Plus size={18} /></button>
        <button type="button" aria-label="模型设置" title="模型设置" disabled={busy} onClick={() => setShowConfig(value => !value)}><Settings2 size={17} /></button>
        <button type="button" aria-label="收起面板" title="收起面板" onClick={hide}><PanelRightClose size={18} /></button>
      </header>
      {showConfig ? <AIConfig onBack={() => setShowConfig(false)} /> : <>
      {(status || progress !== undefined) && <div className="assistant-status" role="status">
        <span>{status}</span>{progress !== undefined && <>
          <progress value={progress} max={1} aria-label="模型下载进度" />
          <span>{Math.floor(progress * 100)}%</span>
        </>}
      </div>}
      <div className="assistant-messages" role="log">
        {!messages.length && <div className="assistant-intro">
          <span className="assistant-mark assistant-hero-mark"><Sparkles size={30} /></span>
          <h2>今天想在 大聪明OS 做什么？</h2>
          <p>打开应用、编写代码，或者问我一个问题。</p>
          <div className="assistant-suggestions">
            {tools.map(({ icon: Icon, label }) => <button key={label} type="button" disabled={busy}
              onClick={() => void send(label)}><Icon size={16} />{label}</button>)}
          </div>
        </div>}
        {messages.map((message, index) => <ChatBubble key={index} message={message} />)}
        {streaming && <div className="assistant-bubble assistant">{streaming}</div>}
        {!!steps.length && <ol className="assistant-step-list" aria-label="执行进度" aria-live="polite">
          {steps.map(step => <li key={step.id + step.label} data-state={step.state}>
            <strong>{step.label}</strong><span>{step.state === 'running' ? '进行中' : step.state === 'done' ? '完成' : '失败'}</span>
            {step.detail && <small>{step.detail}</small>}
          </li>)}
        </ol>}
        {!!actions.length && <section className="assistant-actions" aria-label="待确认操作">
          {actions.map((action, index) => <div key={index}>
            <strong>{describeAction(action)}</strong>
            {action.type === 'request-url' && <div>{action.url}</div>}
            {action.type === 'mindmap' && <ul className="assistant-map-preview">
              {action.branches.map(branch => <li key={branch.title}>{branch.title}{branch.children.length ? ' · ' + branch.children.join('、') : ''}</li>)}
            </ul>}
            {action.type === 'sheet' && <ul className="assistant-sheet-preview">
              {action.cells.map(edit => <li key={edit.cell}><label>
                <b>{edit.cell}</b><input aria-label={edit.cell} value={edit.value} maxLength={500} onChange={event => {
                  const value = event.currentTarget.value;
                  setActions(current => current.map((item, position) => position === index && item.type === 'sheet' ?
                    { ...item, cells: item.cells.map(cell => cell.cell === edit.cell ? { ...cell, value } : cell) } : item));
                }} />
              </label></li>)}
            </ul>}
            {action.type === 'code' && <textarea className="assistant-code-review" aria-label={`审阅 ${action.name}`}
              value={action.code} spellCheck={false} rows={4} onChange={event => {
                const code = event.target.value;
                setActions(current => current.map((item, position) => position === index && item.type === 'code' ? { ...item, code } : item));
              }} />}
          </div>)}
          <div className="assistant-action-buttons">
            <button className="btn-accent" disabled={actions.some(action => action.type === 'code' && !action.code.trim())}
              onClick={() => void applyActions()}>确认执行</button>
            <button onClick={() => setActions([])}>取消</button>
          </div>
        </section>}
        <div ref={bottom} />
      </div>
      <form className="assistant-compose" onSubmit={event => { event.preventDefault(); void send(); }}>
        <textarea ref={composer} aria-label="消息" placeholder="输入问题或应用指令…" value={input} onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }} />
        <div className="assistant-compose-tools">
          <AssistantSelect label="模型" value={settings.aiMode} above disabled={busy} onSelect={changeModel} options={[
            { value: 'local', label: '本地模型', detail: 'MiniCPM5‑1B · 可离线使用' },
            { value: 'api', label: 'API 模型', detail: settings.aiApiKey ? settings.aiModel : '配置提供商、模型和密钥' },
          ]} />
          <AssistantSelect label="工具执行权限" value={permission} above disabled={busy} onSelect={changePermission} options={[
            { value: 'confirm', label: '执行前确认' },
            { value: 'full', label: '完全权限' },
          ]} />
          <details className="assistant-tool-list">
            <summary aria-label="可用工具" title="可用工具"><Wrench size={15} /></summary>
            <div>
              <strong>可用工具</strong>
              <ul><li>打开及管理应用窗口</li><li>生成、绘制并保存思维导图</li><li>修改接口调试当前 HTTP 请求的地址</li><li>填写、校验并保存新工作簿</li><li>生成、运行并自动修复 Python / JavaScript</li></ul>
              <p>完全权限会自动执行已接入的 大聪明OS 工具。</p>
            </div>
          </details>
          {busy ? <button className="assistant-send" type="button" aria-label="停止" onClick={() => task.current?.abort()}><Square size={16} /></button> :
            <button className="assistant-send" aria-label="发送" disabled={!input.trim()} type="submit"><ArrowUp size={19} /></button>}
        </div>
      </form>
      </>}
    </div>
  );
};

const AIConfig: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { settings, setSettings, addNotification } = useSystemStore();
  const [form, setForm] = useState({ ...settings });
  const save = () => {
    const { aiProvider, aiApiKey, aiModel, aiAccountId, aiBaseUrl } = form;
    setSettings({ aiMode: 'api', aiProvider, aiApiKey: aiApiKey.trim(), aiModel: aiModel.trim(), aiAccountId: aiAccountId.trim(), aiBaseUrl: aiBaseUrl.trim() });
    addNotification({ title: 'AI 设置已保存到本机', type: 'success' });
    onBack();
  };

  return (
    <form className="assistant-config" onSubmit={event => { event.preventDefault(); save(); }}>
      <h3>API 模型设置</h3>
      <p>使用 API 模型需要登录已部署的 大聪明OS 服务。</p>

      <div className="assistant-config-fields">
        <div>
          <span>AI 提供商</span>
          <AssistantSelect label="AI 提供商" value={form.aiProvider} options={providers}
            onSelect={aiProvider => setForm(f => ({ ...f, aiProvider }))} />
        </div>
        <label>API Key<input type="password" required value={form.aiApiKey}
          onChange={e => setForm(f => ({ ...f, aiApiKey: e.target.value }))} autoComplete="off" /></label>
        <label>模型名称<input type="text" required value={form.aiModel}
          onChange={e => setForm(f => ({ ...f, aiModel: e.target.value }))} placeholder="gpt-4o-mini" /></label>
        {form.aiProvider === 'cloudflare' && <label>Cloudflare Account ID<input type="text" required value={form.aiAccountId}
          onChange={e => setForm(f => ({ ...f, aiAccountId: e.target.value }))} /></label>}
        {form.aiProvider === 'custom' && <label>Base URL<input type="url" required value={form.aiBaseUrl}
          onChange={e => setForm(f => ({ ...f, aiBaseUrl: e.target.value }))} placeholder="https://api.example.com/v1" /></label>}
      </div>

      <div className="assistant-action-buttons">
        <button className="btn-accent" type="submit" disabled={!form.aiApiKey.trim() || !form.aiModel.trim()}>保存并使用 API 模型</button>
        <button type="button" onClick={onBack}>取消</button>
      </div>
    </form>
  );
};
