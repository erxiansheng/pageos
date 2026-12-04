import React, { useState } from 'react';
import type { AppProps } from '@/types/app.types';
import { MAX_WINDOW_TRANSPARENCY, useSystemStore, windowTransparency, type SystemSettings } from '@/store/system.store';
import { useAuthStore } from '@/store/auth.store';
import { authApi } from '@/api/auth.api';
import { syncNow } from '@/lib/syncManager';
import {
  Palette, Cpu, Lock, Info, Sun, Moon, HardDrive, Wifi, Maximize, Minimize,
} from 'lucide-react';

type Section = 'appearance' | 'ai' | 'network' | 'security' | 'about';

export const Settings: React.FC<AppProps> = ({ initialSection }) => (
  <SettingsPanel key={initialSection === 'network' ? 'network' : 'appearance'} initialSection={initialSection} />
);

function SettingsPanel({ initialSection }: { initialSection?: string }) {
  const [section, setSection] = useState<Section>(initialSection === 'network' ? 'network' : 'appearance');
  const { settings, setSettings, addNotification } = useSystemStore();

  const nav: { key: Section; label: string; icon: React.ReactNode }[] = [
    { key: 'appearance', label: '外观', icon: <Palette size={16} /> },
    { key: 'ai', label: 'AI 设置', icon: <Cpu size={16} /> },
    { key: 'network', label: '网络与同步', icon: <Wifi size={16} /> },
    { key: 'security', label: '安全', icon: <Lock size={16} /> },
    { key: 'about', label: '关于', icon: <Info size={16} /> },
  ];

  const save = (newSettings: typeof settings) => {
    setSettings(newSettings);
    addNotification({ title: '设置已保存到本机', type: 'info' });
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
        {section === 'network' && <NetworkSection settings={settings} onSave={save} />}
        {section === 'security' && <SecuritySection />}
        {section === 'about' && <AboutSection />}
      </div>
    </div>
  );
};

/* ── Appearance ── */
const WALLPAPERS = [
  { id: 'default', label: '桌面默认', style: 'linear-gradient(135deg,#1a1a2e,#16213e,#0a3d6b)' },
  { id: 'lake', label: '晴日湖景', style: 'url(/wallpapers/alpine-lake.jpg) center / cover #27758c' },
  { id: 'coast', label: '海岸暮色', style: 'url(/wallpapers/blue-coast.jpg) center / cover #27758c' },
  { id: 'sunset', label: '夕阳', style: 'linear-gradient(135deg,#f093fb,#f5576c)' },
  { id: 'forest', label: '翠绿森林', style: 'linear-gradient(135deg,#134e5e,#71b280)' },
  { id: 'ocean', label: '深海', style: 'linear-gradient(135deg,#2980b9,#6dd5fa,#ffffff)' },
  { id: 'night', label: '极夜', style: 'linear-gradient(135deg,#0f0c29,#302b63,#24243e)' },
  { id: 'aurora', label: '极光', style: 'linear-gradient(135deg,#a8edea,#fed6e3)' },
];

const AppearanceSection: React.FC<{ settings: SystemSettings; onSave: (s: SystemSettings) => void }> = ({ settings, onSave }) => {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(!!document.fullscreenElement);
  const transparency = windowTransparency(settings.windowTransparency);
  const setSettings = useSystemStore(state => state.setSettings);
  React.useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (e) {
      console.warn('Fullscreen toggle failed', e);
    }
  };

  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>外观</h2>

      <div id="desktop-style-heading" style={{ fontWeight: 600, marginBottom: 10 }}>桌面风格</div>
      <div className="desktop-style-options" role="group" aria-labelledby="desktop-style-heading">
        {(['mac', 'windows'] as const).map(style => (
          <button type="button" key={style} aria-pressed={(settings.desktopStyle === 'windows' ? 'windows' : 'mac') === style}
            onClick={() => onSave({ ...settings, desktopStyle: style })}>
            <span className={`desktop-style-preview ${style}`} aria-hidden="true"><i /><i /></span>
            {style === 'mac' ? 'macOS 风格' : 'Windows 风格'}
          </button>
        ))}
      </div>

      <label style={{ fontWeight: 600, display: 'block', marginBottom: 10, fontSize: 14 }}>主题</label>
      <div style={{ display: 'flex', gap: 10, marginBottom: 24 }}>
        {(['light', 'dark'] as const).map(t => (
          <button key={t} aria-pressed={settings.theme === t} onClick={() => onSave({ ...settings, theme: t })}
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

      <div style={{ marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <label htmlFor="window-transparency" style={{ fontWeight: 600 }}>窗口背景透明度</label>
          <output htmlFor="window-transparency" style={{ color: 'var(--win-text-secondary)' }}>{transparency}%</output>
        </div>
        <input id="window-transparency" type="range" min={0} max={MAX_WINDOW_TRANSPARENCY}
          style={{ width: '100%', accentColor: 'var(--win-accent)' }} value={transparency}
          onChange={event => setSettings({ windowTransparency: event.currentTarget.valueAsNumber })} />
      </div>

      <label style={{ fontWeight: 600, display: 'block', marginBottom: 10, fontSize: 14 }}>显示模式</label>
      <div style={{ display: 'flex', gap: 10, marginBottom: 24, alignItems: 'center' }}>
        <button onClick={toggleFullscreen}
          style={{
            padding: '8px 16px', borderRadius: 8, cursor: 'pointer',
            border: '1px solid var(--win-surface-stroke)',
            background: isFullscreen ? 'rgba(var(--win-accent-rgb,0,120,212),0.12)' : 'transparent',
            color: 'var(--win-text)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6,
          }}>
          {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
          {isFullscreen ? '退出全屏' : '进入全屏'}
        </button>
        <span style={{ fontSize: 12, color: 'var(--win-text-secondary)' }}>
          {isFullscreen ? '当前已进入浏览器全屏模式' : '将整个 PageOS 切换到全屏（按 Esc 可退出）'}
        </span>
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
const AISection: React.FC<{ settings: SystemSettings; onSave: (s: SystemSettings) => void }> = ({ settings, onSave }) => {
  const [form, setForm] = useState({ ...settings });
  const update = <K extends keyof SystemSettings>(k: K, v: SystemSettings[K]) => setForm(f => ({ ...f, [k]: v }));

  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>AI 设置</h2>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>AI 提供商</label>
      <select value={form.aiProvider} onChange={e => update('aiProvider', e.target.value as SystemSettings['aiProvider'])}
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

/* ── Network & Sync Section ── */
const NetworkSection: React.FC<{ settings: SystemSettings; onSave: (s: SystemSettings) => void }> = ({ settings, onSave }) => {
  const [interval, setIntervalSec] = useState<number>(settings.syncIntervalSec ?? 30);
  const lastSyncAt = useSystemStore((s) => s.lastSyncAt);
  const { isAuthenticated, openLogin } = useAuthStore();
  const [syncing, setSyncing] = useState(false);

  const apply = () => {
    const n = Math.max(0, Math.min(3600, Math.floor(interval) || 0));
    setIntervalSec(n);
    onSave({ ...settings, syncIntervalSec: n });
  };

  const triggerSync = async () => {
    setSyncing(true);
    try { await syncNow(); } finally { setSyncing(false); }
  };

  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>网络与同步</h2>

      <div style={{ marginBottom: 20, padding: 14, borderRadius: 8, background: 'rgba(0,120,212,0.06)', border: '1px solid rgba(0,120,212,0.18)', fontSize: 13, lineHeight: 1.6 }}>
        文件保存在浏览器的 IndexedDB 中。登录后可在设备之间同步 PageOS 文件和系统偏好。
      </div>

      <label style={{ display: 'block', marginBottom: 4, fontSize: 13, fontWeight: 500 }}>
        自动同步间隔（秒，0 表示关闭）
      </label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <input type="number" min={0} max={3600} step={5}
          value={interval} onChange={(e) => setIntervalSec(parseInt(e.target.value, 10) || 0)}
          style={{ width: 120 }} />
        <button className="app-toolbar-btn primary" onClick={apply}>保存间隔</button>
        {[15, 30, 60, 120].map((v) => (
          <button key={v} className="app-toolbar-btn"
            onClick={() => { setIntervalSec(v); onSave({ ...settings, syncIntervalSec: v }); }}>
            {v} 秒
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <button className="app-toolbar-btn primary" onClick={isAuthenticated ? triggerSync : openLogin} disabled={syncing}>
          {!isAuthenticated ? '登录云端同步' : syncing ? '同步中…' : '立即同步'}
        </button>
        <span style={{ fontSize: 12, color: 'var(--win-text-secondary)' }}>
          {lastSyncAt ? `上次同步：${new Date(lastSyncAt).toLocaleString('zh-CN')}` : '尚未进行同步'}
        </span>
      </div>

      <div style={{ fontSize: 12, color: 'var(--win-text-secondary)' }}>
        如果多台设备同时编辑同一个文件，发现版本冲突时会保留本机编辑并通知你。
      </div>
    </div>
  );
};

/* ── Security Section ── */
const SecuritySection: React.FC = () => {
  const { isAuthenticated, openLogin } = useAuthStore();
  const [current, setCurrent] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const { addNotification } = useSystemStore();

  const changePassword = async () => {
    if (newPw.length < 8) { setMsg('请输入至少 8 位的新密码'); return; }
    if (newPw !== confirm) { setMsg('两次密码不一致'); return; }
    try {
      // Verify current password first
      const res = await authApi.login(current);
      if (!res.ok) { setMsg('当前密码错误'); return; }
      if (!(await authApi.setPassword(newPw)).ok) { setMsg('修改失败，请重试'); return; }
      addNotification({ title: '密码已更改', body: '新密码已生效', type: 'info' });
      setCurrent(''); setNewPw(''); setConfirm(''); setMsg('');
    } catch {
      setMsg('修改失败，请重试');
    }
  };

  return (
    <div>
      <h2 style={{ marginBottom: 20, fontSize: 18, fontWeight: 600 }}>安全</h2>
      {!isAuthenticated ? <button className="btn-accent" onClick={openLogin}>登录云端同步</button> : <>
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

      {msg && <div style={{ color: 'var(--win-danger-text)', marginBottom: 12, fontSize: 13 }}>{msg}</div>}

      <button className="btn-accent" onClick={changePassword}>更改密码</button>
      </>}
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
      ['内核', 'Edge Runtime'],
      ['存储', 'KV'],
      ['前端框架', 'React 19 + TypeScript'],
      ['构建工具', 'Vite 8'],
      ['样式', 'TailwindCSS 4'],
    ].map(([k, v]) => (
      <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--win-surface-stroke)', fontSize: 14 }}>
        <span style={{ color: 'var(--win-text-secondary)' }}>{k}</span>
        <span style={{ fontWeight: 500 }}>{v}</span>
      </div>
    ))}
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--win-surface-stroke)', fontSize: 14 }}>
      <span style={{ color: 'var(--win-text-secondary)' }}>作者B站</span>
      <a href="https://space.bilibili.com/305679133" target="_blank" rel="noreferrer"
        style={{ fontWeight: 600, color: 'var(--win-accent)', textDecoration: 'none' }}>
        点击访问
      </a>
    </div>
  </div>
);
