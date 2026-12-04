import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppWindow, ArrowUp, Code2, PanelRightClose, Plus, Settings2, Sparkles, Square, Wrench } from 'lucide-react';
import { useWindowStore } from '@/store/window.store';
import type { AppProps } from '@/types/app.types';
import { aiApi, type ChatMessage } from '@/api/ai.api';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { useOpenApp } from '@/hooks/useOpenApp';
import { actionSchema, applyAssistantAction, assistantPrompt, codeRequest, describeAction, explicitAppActions, readActions, readGeneratedCode, visibleReply, wantsAppAction, type AssistantAction } from './assistantActions';
import { localChat, startLocalAssistant, type LocalAssistant } from './localAssistant';
import { inlineSheet, parseSheet, sheetPrompt, sheetSchema, wantsSheet } from './sheetWorkflow';
import './ai-chat.css';

const CHAT_KEY = 'pageos:assistant-chat';
const PERMISSION_KEY = 'pageos:assistant-execution';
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

  async function perform(pending: AssistantAction[], signal: AbortSignal) {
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
        const result = await applyAssistantAction(action, openApp, signal, report);
        if (action.type !== 'sheet') report(describeAction(action), typeof result === 'string' || result.ok ? 'done' : 'error',
          typeof result === 'string' ? result : result.output.slice(0, 240));
        if (typeof result === 'string') results.push(action.type === 'sheet' ? '✓ 已保存到文档 / ' + result : '✓ ' + describeAction(action));
        else results.push((result.ok ? '✓ 已运行' : '运行失败') + ' · ' + describeAction(action).replace(/^创建并运行 /, '') +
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
    const sheet = wantsSheet(text);
    if (sheet && /(?:当前|现有|这张|原有).{0,6}(?:表格|工作簿|工作表)|打开.{0,30}\.xlsx/iu.test(text)) {
      setStatus('当前表格工具可新建并填写工作簿。请选择新建工作簿，以免修改已有文件。');
      return;
    }
    let inline;
    try { inline = sheet ? inlineSheet(text) : undefined; }
    catch (err) { setStatus(err instanceof Error ? err.message : '表格指令无效'); return; }
    const direct = sheet ? [] : explicitAppActions(text);
    if (!inline && !direct.length && !local && !settings.aiApiKey) { setShowConfig(true); return; }
    if (!inline && !direct.length && !local && !isAuthenticated) { openLogin(); return; }
    const updated: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(updated);
    setInput('');
    setActions([]);
    setSteps([]);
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

    const code = !sheet && codeRequest(text);
    const plan = !sheet && !code && wantsAppAction(text);
    await work(async signal => {
      const context: ChatMessage[] = sheet ? [
        { role: 'system', content: sheetPrompt }, { role: 'user', content: text },
      ] : code ? [
        { role: 'system', content: `你编写可直接运行的${code.name.toLowerCase().endsWith('.py') ? ' Python ' : ' JavaScript '}程序。根据用户要求输出 JSON 对象，唯一字段 code 保存完整程序字符串。code 只包含程序源代码，不能包含文件名、Markdown、标签或解释。` },
        { role: 'user', content: text.replace(/(?:文件名(?:叫|为|是)?|命名为|保存为|named|filename)\s*[^\s，。！？,;]+/gi, '') },
      ] : [{ role: 'system', content: assistantPrompt(plan) },
        ...(plan ? [updated.at(-1)!] : updated.slice(local ? -4 : -30).map(message =>
          local ? { ...message, content: message.content.slice(0, 950) } : message))];

      async function generate(session?: LocalAssistant) {
        const format = sheet ? sheetSchema : code ? 'code' : plan ? actionSchema : undefined;
        const stream = session ? localChat(session, context, signal, format) : aiApi.chatStream(context, settings, signal);
        setStatus(sheet || code || plan ? '正在准备工具操作…' : '正在生成回复…');
        let answer = '';
        for await (const piece of stream) {
          answer += piece;
          if (!format && !/^[{[<]/.test(answer.trimStart())) setStreaming(visibleReply(answer));
        }
        signal.throwIfAborted();
        return answer;
      }

      let answer: string;
      if (local) {
        const session = await connect(signal);
        try { answer = await generate(session); }
        catch (err) {
          if (session.backend !== 'GPU' || signal.aborted) throw err;
          await session.engine.exit().catch(() => {});
          engine.current = null;
          setStreaming('');
          answer = await generate(await connect(signal, true));
        }
      } else {
        answer = await generate();
      }
      const content = answer.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      const program = code && readGeneratedCode(content);
      const pending: AssistantAction[] = sheet ? [parseSheet(content)] : code && program && program.length <= 24_000 ? [{ ...code, code: program }] :
        plan ? readActions(content) : [];
      const reply = pending.length ? (code ? '代码已生成。检查后可以在代码工作台运行。' : '请确认要执行的应用操作。') :
        code ? '这次没有生成完整程序。请补充语言和预期输出后重试。' :
        plan ? '没有识别到对应的应用。可以用应用库中的名称重试。' :
        visibleReply(content) || '没有收到可显示的回复，请重试。';
      if (pending.length && permission === 'full') {
        await perform(pending, signal);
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
  const modelLabel = local ? ('MiniCPM5‑1B' + (backend ? ' · ' + backend : '')) :
    settings.aiApiKey ? settings.aiModel : '未连接模型';
  const tools = [
    { icon: Code2, label: '打开代码编辑器' },
    { icon: AppWindow, label: '打开表格' },
    { icon: AppWindow, label: '新建表格，A1=合计，A2=2，A3=3，A4==SUM(A2:A3)' },
    { icon: Code2, label: '写个 Python 程序计算 1 到 100 的和并运行' },
  ];

  return (
    <div className="pageos-assistant">
      <header className="assistant-toolbar">
        <span className="assistant-mark"><Sparkles size={17} /></span>
        <div className="assistant-title"><strong>PageOS 助手</strong><small>{modelLabel}</small></div>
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
          <h2>今天想在 PageOS 做什么？</h2>
          <p>打开应用、编写代码，或者问我一个问题。</p>
          <div className="assistant-suggestions">
            {tools.map(({ icon: Icon, label }) => <button key={label} type="button" disabled={busy}
              onClick={() => void send(label)}><Icon size={16} />{label}</button>)}
          </div>
        </div>}
        {messages.map((message, index) => <div key={index} className={`assistant-bubble ${message.role}`}>{message.content}</div>)}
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
          <button type="button" className="assistant-model-button" disabled={busy} aria-pressed={local} onClick={() => void work(async signal => {
            await connect(signal);
            setSettings({ aiMode: 'local' });
            setStatus('MiniCPM5‑1B 已连接，可以离线使用。');
          })}>{backend || local ? '内置模型' : '使用内置'}</button>
          <button type="button" className="assistant-model-button" disabled={busy} onClick={() => setShowConfig(true)}>第三方 API</button>
          <select className="assistant-permission" aria-label="工具执行权限" disabled={busy} value={permission}
            onChange={event => changePermission(event.target.value === 'full' ? 'full' : 'confirm')}>
            <option value="confirm">执行前确认</option>
            <option value="full">完全权限</option>
          </select>
          <details className="assistant-tool-list">
            <summary aria-label="可用工具" title="可用工具"><Wrench size={15} /></summary>
            <div>
              <strong>可用工具</strong>
              <ul><li>打开及管理应用窗口</li><li>填写、校验并保存新工作簿</li><li>生成、保存并运行 Python / JavaScript</li></ul>
              <p>完全权限会自动执行已接入的 PageOS 工具。</p>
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
    setSettings({ aiMode: 'api', aiProvider, aiApiKey, aiModel, aiAccountId, aiBaseUrl });
    addNotification({ title: 'AI 设置已保存到本机', type: 'success' });
    onBack();
  };

  return (
    <div style={{ padding: 20, color: 'var(--win-text)', overflowY: 'auto', height: '100%' }}>
      <h3 style={{ marginBottom: 16, fontSize: 16 }}>AI 助手配置</h3>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>AI 提供商</label>
      <select value={form.aiProvider} onChange={(e) => setForm(f => ({ ...f, aiProvider: e.target.value as typeof form.aiProvider }))}
        style={{ display: 'block', width: '100%', padding: '6px 10px', marginBottom: 12, borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'var(--win-surface-2)', color: 'var(--win-text)', fontSize: 14 }}>
        <option value="openai">OpenAI</option>
        <option value="cloudflare">Cloudflare AI</option>
        <option value="gemini">Google Gemini</option>
        <option value="custom">自定义 (OpenAI 兼容)</option>
      </select>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>API Key</label>
      <input type="password" value={form.aiApiKey} onChange={(e) => setForm(f => ({ ...f, aiApiKey: e.target.value }))}
        placeholder="sk-..." style={{ display: 'block', width: '100%', marginBottom: 12 }} />

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>模型名称</label>
      <input type="text" value={form.aiModel} onChange={(e) => setForm(f => ({ ...f, aiModel: e.target.value }))}
        placeholder="gpt-4o-mini" style={{ display: 'block', width: '100%', marginBottom: 12 }} />

      {form.aiProvider === 'cloudflare' && (
        <>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>Cloudflare Account ID</label>
          <input type="text" value={form.aiAccountId} onChange={(e) => setForm(f => ({ ...f, aiAccountId: e.target.value }))}
            placeholder="xxxxxxxx..." style={{ display: 'block', width: '100%', marginBottom: 12 }} />
        </>
      )}

      {(form.aiProvider === 'custom') && (
        <>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>Base URL</label>
          <input type="url" value={form.aiBaseUrl} onChange={(e) => setForm(f => ({ ...f, aiBaseUrl: e.target.value }))}
            placeholder="https://api.example.com/v1" style={{ display: 'block', width: '100%', marginBottom: 12 }} />
        </>
      )}

      <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <button className="btn-accent" onClick={save}>
          保存配置
        </button>
        <button onClick={onBack} style={{ padding: '6px 16px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'transparent', cursor: 'pointer', color: 'var(--win-text)', fontSize: 14 }}>取消</button>
      </div>
    </div>
  );
};
