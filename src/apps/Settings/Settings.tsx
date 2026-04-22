import React, { useState } from 'react';
import type { AppProps } from '@/types/app.types';
import { useSystemStore } from '@/store/system.store';
import { settingsApi } from '@/api/settings.api';
import { authApi } from '@/api/auth.api';
import {
  Palette, Cpu, Lock, Info, Sun, Moon, HardDrive
} from 'lucide-react';

type Section = 'appearance' | 'ai' | 'security' | 'about';

export const Settings: React.FC<AppProps> = (_props) => {
  const [section, setSection] = useState<Section>('appearance');
  const { settings, setSettings, addNotification } = useSystemStore();

  const nav: { key: Section; label: string; icon: React.ReactNode }[] = [
    { key: 'appearance', label: '外观', icon: <Palette size={16} /> },
    { key: 'ai', label: 'AI 设置', icon: <Cpu size={16} /> },
    { key: 'security', label: '安全', icon: <Lock size={16} /> },
    { key: 'about', label: '关于', icon: <Info size={16} /> },
  ];

  const save = async (newSettings: typeof settings) => {
    setSettings(newSettings);
    try {
      const ok = await settingsApi.set(newSettings);
      if (ok) {
        addNotification({ title: '设置已保存', body: '更改已应用', type: 'info' });
      } else {
        addNotification({ title: '保存失败', body: '无法写入服务器', type: 'warning' });
      }
    } catch {
      addNotification({ title: '保存失败', body: '无法写入服务器', type: 'warning' });
    }
  };

  return (
    <div style={{ display: 'flex', height: '100%', color: 'var(--win-text)' }}>
      {/* Sidebar */}
      <div style={{
        width: 180, flexShrink: 0, borderRight: '1px solid var(--win-surface-stroke)',
        padding: '12px 8px', background: 'rgba(0,0,0,0.03)',
      }}>
        {nav.map(n => (
          <button key={n.key} onClick={() => setSection(n.key)}
            style={{
              display: 'flex', alignItems: 'center', gap: 10, width: '100%',
              padding: '8px 12px', borderRadius: 6, border: 'none', cursor: 'pointer',
              background: section === n.key ? 'rgba(var(--win-accent-rgb, 0,120,212), 0.15)' : 'transparent',
              color: section === n.key ? 'var(--win-accent)' : 'var(--win-text)',
              fontWeight: section === n.key ? 600 : 400,
              textAlign: 'left', fontSize: 13, marginBottom: 2,
            }}>
            {n.icon}{n.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
        {section === 'appearance' && <AppearanceSection settings={settings} onSave={save} />}
        {section === 'ai' && <AISection settings={settings} onSave={save} />}
        {section === 'security' && <SecuritySection />}
        {section === 'about' && <AboutSection />}
      </div>
    </div>
  );
};

/* ── Appearance ── */
const WALLPAPERS = [
  { id: 'default', label: '深空蓝', style: 'linear-gradient(135deg,#1a2a6c,#b21f1f,#fdbb2d)' },
  { id: 'sunset', label: '夕阳', style: 'linear-gradient(135deg,#f093fb,#f5576c)' },
  { id: 'forest', label: '翠绿森林', style: 'linear-gradient(135deg,#134e5e,#71b280)' },
  { id: 'ocean', label: '深海', style: 'linear-gradient(135deg,#2980b9,#6dd5fa,#ffffff)' },
  { id: 'night', label: '极夜', style: 'linear-gradient(135deg,#0f0c29,#302b63,#24243e)' },
  { id: 'aurora', label: '极光', style: 'linear-gradient(135deg,#a8edea,#fed6e3)' },
];

const AppearanceSection: React.FC<{ settings: any; onSave: (s: any) => void }> = ({ settings, onSave }) => {
  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>外观</h2>

      <label style={{ fontWeight: 600, display: 'block', marginBottom: 10, fontSize: 14 }}>主题</label>
      <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
        {(['light', 'dark'] as const).map(t => (
          <button key={t} onClick={() => onSave({ ...settings, theme: t })}
            style={{
              padding: '8px 20px', borderRadius: 8, cursor: 'pointer',
              border: settings.theme === t ? '2px solid var(--win-accent)' : '1px solid var(--win-surface-stroke)',
              background: settings.theme === t ? 'rgba(var(--win-accent-rgb,0,120,212),0.1)' : 'transparent',
              color: 'var(--win-text)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6,
            }}>
            {t === 'light' ? <Sun size={14} /> : <Moon size={14} />}
            {t === 'light' ? '浅色' : '深色'}
          </button>
        ))}
      </div>

      <label style={{ fontWeight: 600, display: 'block', marginBottom: 10, fontSize: 14 }}>壁纸</label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
        {WALLPAPERS.map(w => (
          <div key={w.id} onClick={() => onSave({ ...settings, wallpaper: w.id })}
            style={{
              height: 80, borderRadius: 8, cursor: 'pointer',
              background: w.style,
              border: settings.wallpaper === w.id ? '2px solid var(--win-accent)' : '2px solid transparent',
              boxSizing: 'border-box', position: 'relative', overflow: 'hidden',
            }}>
            <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: '4px 6px', background: 'rgba(0,0,0,0.4)', fontSize: 11, color: 'white' }}>
              {w.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ── AI Section ── */
const AISection: React.FC<{ settings: any; onSave: (s: any) => void }> = ({ settings, onSave }) => {
  const [form, setForm] = useState({ ...settings });
  const update = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }));

  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>AI 设置</h2>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>AI 提供商</label>
      <select value={form.aiProvider} onChange={e => update('aiProvider', e.target.value)}
        style={{ display: 'block', width: '100%', marginBottom: 14, padding: '6px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)', background: 'var(--win-surface-2)', color: 'var(--win-text)', fontSize: 14 }}>
        <option value="openai">OpenAI</option>
        <option value="cloudflare">Cloudflare AI</option>
        <option value="gemini">Google Gemini</option>
        <option value="custom">自定义 (OpenAI 兼容)</option>
      </select>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>API Key</label>
      <input type="password" value={form.aiApiKey} onChange={e => update('aiApiKey', e.target.value)}
        placeholder="sk-..." style={{ display: 'block', width: '100%', marginBottom: 14 }} />

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>模型</label>
      <input type="text" value={form.aiModel} onChange={e => update('aiModel', e.target.value)}
        placeholder="gpt-4o-mini" style={{ display: 'block', width: '100%', marginBottom: 14 }} />

      {form.aiProvider === 'cloudflare' && (
        <>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>Account ID</label>
          <input type="text" value={form.aiAccountId} onChange={e => update('aiAccountId', e.target.value)}
            style={{ display: 'block', width: '100%', marginBottom: 14 }} />
        </>
      )}

      {form.aiProvider === 'custom' && (
        <>
          <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>Base URL</label>
          <input type="url" value={form.aiBaseUrl} onChange={e => update('aiBaseUrl', e.target.value)}
            placeholder="https://api.example.com/v1" style={{ display: 'block', width: '100%', marginBottom: 14 }} />
        </>
      )}

      <button className="btn-accent" onClick={() => onSave(form)}>保存 AI 设置</button>
    </div>
  );
};

/* ── Security Section ── */
const SecuritySection: React.FC = () => {
  const [current, setCurrent] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const { addNotification } = useSystemStore();

  const changePassword = async () => {
    if (!newPw) { setMsg('请输入新密码'); return; }
    if (newPw !== confirm) { setMsg('两次密码不一致'); return; }
    try {
      // Verify current password first
      const res = await authApi.login(current);
      if (!res.ok) { setMsg('当前密码错误'); return; }
      await authApi.setPassword(newPw);
      addNotification({ title: '密码已更改', body: '新密码已生效', type: 'info' });
      setCurrent(''); setNewPw(''); setConfirm(''); setMsg('');
    } catch {
      setMsg('修改失败，请重试');
    }
  };

  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>安全</h2>
      <h3 style={{ marginBottom: 14, fontSize: 14, fontWeight: 600 }}>更改密码</h3>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>当前密码</label>
      <input type="password" value={current} onChange={e => setCurrent(e.target.value)}
        style={{ display: 'block', width: '100%', marginBottom: 12 }} />

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>新密码</label>
      <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)}
        style={{ display: 'block', width: '100%', marginBottom: 12 }} />

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>确认新密码</label>
      <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)}
        style={{ display: 'block', width: '100%', marginBottom: 16 }} />

      {msg && <div style={{ color: '#f47174', marginBottom: 12, fontSize: 13 }}>{msg}</div>}

      <button className="btn-accent" onClick={changePassword}>更改密码</button>
    </div>
  );
};

/* ── About Section ── */
const AboutSection: React.FC = () => (
  <div>
    <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>关于</h2>
    <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24, padding: 20, borderRadius: 12, background: 'linear-gradient(135deg,#1a2a6c,#b21f1f,#fdbb2d)', color: 'white' }}>
      <HardDrive size={40} />
      <div>
        <div style={{ fontSize: 24, fontWeight: 700 }}>PageOS</div>
        <div style={{ fontSize: 13, opacity: 0.9 }}>版本 1.0.0</div>
      </div>
    </div>

    {[
      ['操作系统', 'PageOS 1.0'],
      ['内核', 'Cloudflare Edge Runtime'],
      ['存储', 'Cloudflare KV'],
      ['前端框架', 'React 19 + TypeScript'],
      ['构建工具', 'Vite 8'],
      ['样式', 'TailwindCSS 4'],
    ].map(([k, v]) => (
      <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--win-surface-stroke)', fontSize: 14 }}>
        <span style={{ color: 'var(--win-text-secondary)' }}>{k}</span>
        <span style={{ fontWeight: 500 }}>{v}</span>
      </div>
    ))}
  </div>
);
