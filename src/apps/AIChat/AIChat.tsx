import React, { useEffect, useRef, useState } from 'react';
import type { AppProps } from '@/types/app.types';
import { aiApi, type ChatMessage } from '@/api/ai.api';
import { useAuthStore } from '@/store/auth.store';
import { useSystemStore } from '@/store/system.store';
import { useOpenApp } from '@/hooks/useOpenApp';
import { applyAssistantAction, assistantPrompt, codeRequest, describeAction, explicitAppAction, readActions, readGeneratedCode, type AssistantAction } from './assistantActions';
import { localChat, startLocalAssistant, type LocalAssistant } from './localAssistant';
import './ai-chat.css';

const CHAT_KEY = 'pageos:assistant-chat';

function savedChat(): ChatMessage[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null');
    if (Array.isArray(data)) return data.filter(item =>
      (item?.role === 'user' || item?.role === 'assistant') && typeof item.content === 'string');
  } catch { /* start with an empty conversation */ }
  return [];
}

export const AIChat: React.FC<AppProps> = () => {
  const { settings, setSettings } = useSystemStore();
  const { isAuthenticated, openLogin } = useAuthStore();
  const openApp = useOpenApp();
  const [messages, setMessages] = useState(savedChat);
  const [input, setInput] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [progress, setProgress] = useState<number>();
  const [ready, setReady] = useState(false);
  const [actions, setActions] = useState<AssistantAction[]>([]);
  const bottom = useRef<HTMLDivElement>(null);
  const engine = useRef<LocalAssistant>(null);
  const task = useRef<AbortController>(null);
  const local = settings.aiMode === 'local';

  useEffect(() => {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-100))); } catch { /* browser storage unavailable */ }
  }, [messages]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [messages, streaming, actions]);
  useEffect(() => () => {
    task.current?.abort();
    void engine.current?.exit().catch(() => {});
  }, []);

  async function connect(signal: AbortSignal) {
    if (engine.current) return engine.current;
    setStatus('正在缓存 MiniCPM5‑1B…');
    const result = await startLocalAssistant((loaded, total, initializing) => {
      setProgress(loaded / total);
      if (initializing) setStatus('正在启动本机模型…');
    }, signal);
    engine.current = result;
    setReady(true);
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

  async function send() {
    const text = input.trim();
    if (!text || busy || task.current) return;
    const direct = explicitAppAction(text);
    if (!direct && !local && !settings.aiApiKey) { setShowConfig(true); return; }
    if (!direct && !local && !isAuthenticated) { openLogin(); return; }
    const updated: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(updated);
    setInput('');
    setActions([]);
    if (direct) {
      setActions([direct]);
      return;
    }
    const code = codeRequest(text);
    await work(async signal => {
      const context: ChatMessage[] = code ? [
        { role: 'system', content: `你编写可直接运行的${code.name.toLowerCase().endsWith('.py') ? ' Python ' : ' JavaScript '}程序。根据用户要求输出 JSON 对象，唯一字段 code 保存完整程序字符串。code 只包含程序源代码，不能包含文件名、Markdown、标签或解释。` },
        { role: 'user', content: text.replace(/(?:文件名(?:叫|为|是)?|命名为|保存为|named|filename)\s*[^\s，。！？,;]+/gi, '') },
      ] : [{ role: 'system', content: assistantPrompt() },
        ...(local ? updated.slice(-6).map(message => ({ ...message, content: message.content.slice(0, 1100) })) : updated.slice(-30))];
      const stream = local ? localChat(await connect(signal), context, signal, !!code) : aiApi.chatStream(context, settings, signal);
      setStatus('正在生成回复…');
      let answer = '';
      for await (const piece of stream) {
        answer += piece;
        const preview = answer.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').split('```pageos')[0];
        if (!code) setStreaming(preview);
      }
      signal.throwIfAborted();
      const content = answer.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      const program = code && readGeneratedCode(content);
      const result = program && code && program.length <= 24_000 ?
        { text: '代码已生成，请确认。', actions: [{ ...code, code: program }] } : readActions(content);
      if (!result.text && !result.actions.length) throw new Error('模型没有返回可用回复。');
      setMessages([...updated, { role: 'assistant', content: result.text || '请确认以下操作。' }]);
      setActions(result.actions);
      setStatus('');
    });
  }

  async function applyActions() {
    const pending = actions;
    setActions([]);
    await work(async signal => {
      const results: string[] = [];
      for (const action of pending) {
        signal.throwIfAborted();
        try {
          await applyAssistantAction(action, openApp);
          results.push(`✓ ${describeAction(action)}`);
        } catch (err) {
          results.push(`${describeAction(action)} · ${err instanceof Error ? err.message : '操作失败'}`);
        }
      }
      setMessages(current => [...current, { role: 'assistant', content: results.join('\n') }]);
    });
  }

  if (showConfig) return <AIConfig onBack={() => setShowConfig(false)} />;

  return (
    <div className="pageos-assistant">
      <div className="assistant-toolbar">
        <button type="button" aria-pressed={local} disabled={busy} onClick={() => void work(async signal => {
          await connect(signal);
          setSettings({ aiMode: 'local' });
        })}>{ready ? 'MiniCPM5‑1B' : '使用内置'}</button>
        <button type="button" aria-pressed={!local && !!settings.aiApiKey} disabled={busy}
          onClick={() => setShowConfig(true)}>第三方 API</button>
        <button type="button" disabled={busy || !messages.length} onClick={() => { setMessages([]); setActions([]); }}>清空</button>
      </div>
      {(status || progress !== undefined) && <div className="assistant-status" role="status">
        <span>{status}</span>{progress !== undefined && <>
          <progress value={progress} max={1} aria-label="模型下载进度" />
          <span>{Math.floor(progress * 100)}%</span>
        </>}
      </div>}
      <div className="assistant-messages" role="log">
        {!messages.length && <p className="assistant-intro">选择内置 MiniCPM5‑1B（首次约 656 MiB）或第三方 API。试试「打开图像编辑」或「写一个 Python 程序计算 1 到 100 的和并运行」。</p>}
        {messages.map((message, index) => <div key={index} className={`assistant-bubble ${message.role}`}>{message.content}</div>)}
        {streaming && <div className="assistant-bubble assistant">{streaming}</div>}
        {!!actions.length && <section className="assistant-actions" aria-label="待确认操作">
          {actions.map((action, index) => <div key={index}>
            <strong>{describeAction(action)}</strong>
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
        <textarea aria-label="消息" placeholder="输入消息" value={input} onChange={event => setInput(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }} />
        {busy ? <button type="button" onClick={() => task.current?.abort()}>停止</button> :
          <button className="btn-accent" disabled={!input.trim()} type="submit">发送</button>}
      </form>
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
