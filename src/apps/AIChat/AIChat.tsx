import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import { aiApi, type ChatMessage } from '@/api/ai.api';
import { useSystemStore } from '@/store/system.store';
import { useAuthStore } from '@/store/auth.store';
import { Send, Bot, Trash2, Settings } from 'lucide-react';

const CHAT_KEY = 'pageos:assistant-chat';
const greeting: ChatMessage = { role: 'system', content: 'You are a helpful assistant. Respond in Chinese by default.' };

function savedChat(): ChatMessage[] {
  try { return JSON.parse(localStorage.getItem(CHAT_KEY) ?? 'null') ?? [greeting]; }
  catch { return [greeting]; }
}

export const AIChat: React.FC<AppProps> = () => {
  const [messages, setMessages] = useState<ChatMessage[]>(savedChat);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState('');
  const [showConfig, setShowConfig] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const { settings, addNotification } = useSystemStore();
  const { isAuthenticated, openLogin } = useAuthStore();

  useEffect(() => {
    try { localStorage.setItem(CHAT_KEY, JSON.stringify(messages)); } catch { /* Browser storage is unavailable. */ }
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  const visible = messages.filter((m) => m.role !== 'system');

  const send = useCallback(async () => {
    if (!input.trim() || loading) return;
    if (!isAuthenticated) { openLogin(); return; }
    if (!settings.aiApiKey) {
      setShowConfig(true);
      addNotification({ title: 'AI 未配置', body: '请先在此处或系统设置中配置 API Key', type: 'warning' });
      return;
    }

    const userMsg: ChatMessage = { role: 'user', content: input.trim() };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput('');
    setLoading(true);
    setStreaming('');

    try {
      let full = '';
      for await (const chunk of aiApi.chatStream(updated, settings)) {
        full += chunk;
        setStreaming(full);
      }
      setMessages([...updated, { role: 'assistant', content: full }]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : '请求失败';
      setMessages([...updated, { role: 'assistant', content: `❌ ${errMsg}` }]);
      addNotification({ title: 'AI 错误', body: errMsg, type: 'error' });
    } finally {
      setLoading(false);
      setStreaming('');
    }
  }, [input, loading, messages, settings, isAuthenticated, openLogin, addNotification]);

  if (showConfig || !settings.aiApiKey) {
    return <AIConfig onBack={() => setShowConfig(false)} />;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: 'var(--win-text)' }}>
      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px',
        borderBottom: '1px solid var(--win-surface-stroke)',
        background: 'rgba(0,0,0,0.02)', flexShrink: 0,
      }}>
        <Bot size={20} style={{ color: 'var(--win-accent)' }} />
        <span style={{ fontWeight: 600, flex: 1 }}>AI 助手</span>
        <button onClick={() => setMessages([messages[0]])}
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text-secondary)', padding: 4 }} title="清空对话">
          <Trash2 size={14} />
        </button>
        <button onClick={() => setShowConfig(true)}
          style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text-secondary)', padding: 4 }} title="设置">
          <Settings size={14} />
        </button>
        <span style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>
          {settings.aiModel}
        </span>
      </div>

      {/* Messages */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {visible.length === 0 && !loading && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.4, gap: 8 }}>
            <Bot size={40} />
            <div style={{ fontSize: 14 }}>开始对话吧！</div>
          </div>
        )}

        {visible.map((msg, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: msg.role === 'user' ? 'row-reverse' : 'row', gap: 8, alignItems: 'flex-start' }}>
            {msg.role === 'assistant' && (
              <div style={{ width: 28, height: 28, borderRadius: 14, background: 'var(--win-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Bot size={14} color="white" />
              </div>
            )}
            <div style={{
              maxWidth: '75%', padding: '8px 12px', borderRadius: msg.role === 'user' ? '12px 4px 12px 12px' : '4px 12px 12px 12px',
              background: msg.role === 'user' ? 'var(--win-accent)' : 'rgba(128,128,128,0.12)',
              color: msg.role === 'user' ? 'white' : 'var(--win-text)',
              fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
            }}>
              {msg.content}
            </div>
          </div>
        ))}

        {/* Streaming */}
        {loading && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <div style={{ width: 28, height: 28, borderRadius: 14, background: 'var(--win-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Bot size={14} color="white" />
            </div>
            <div style={{
              maxWidth: '75%', padding: '8px 12px', borderRadius: '4px 12px 12px 12px',
              background: 'rgba(128,128,128,0.12)', fontSize: 14, lineHeight: 1.5,
              whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: 'var(--win-text)',
            }}>
              {streaming || (
                <span style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {[0, 1, 2].map(i => (
                    <span key={i} style={{ width: 6, height: 6, borderRadius: 3, background: 'var(--win-accent)',
                      animation: `boot-dot 1.2s ease ${i * 0.2}s infinite` }} />
                  ))}
                </span>
              )}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div style={{
        padding: '10px 12px', borderTop: '1px solid var(--win-surface-stroke)',
        background: 'rgba(0,0,0,0.02)', flexShrink: 0,
      }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
            }}
            placeholder="输入消息... (Enter 发送, Shift+Enter 换行)"
            rows={3}
            style={{
              flex: 1, resize: 'none', padding: '8px 12px',
              borderRadius: 8, border: '1px solid var(--win-surface-stroke)',
              background: 'rgba(128,128,128,0.05)',
              color: 'var(--win-text)', fontSize: 14, fontFamily: 'inherit',
              outline: 'none', lineHeight: 1.5,
            }}
          />
          <button
            onClick={send}
            disabled={!input.trim() || loading}
            className="btn-accent"
            style={{ height: 38, display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Send size={14} />发送
          </button>
        </div>
      </div>
    </div>
  );
};

const AIConfig: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const { settings, setSettings, addNotification } = useSystemStore();
  const [form, setForm] = useState({ ...settings });
  const save = () => {
    setSettings(form);
    addNotification({ title: 'AI 设置已保存到本机', type: 'success' });
    onBack();
  };

  return (
    <div style={{ padding: 20, color: 'var(--win-text)', overflowY: 'auto', height: '100%' }}>
      <h3 style={{ marginBottom: 16, fontSize: 16 }}>AI 助手配置</h3>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>AI 提供商</label>
      <select value={form.aiProvider} onChange={(e) => setForm(f => ({ ...f, aiProvider: e.target.value as any }))}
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
