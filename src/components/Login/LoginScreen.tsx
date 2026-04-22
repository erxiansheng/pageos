import React, { useState, useRef } from 'react';
import { authApi } from '@/api/auth.api';
import { useAuthStore } from '@/store/auth.store';

interface Props {
  isFirstRun: boolean;
  bootError?: string | null;
}

export const LoginScreen: React.FC<Props> = ({ isFirstRun, bootError }) => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const setAuthenticated = useAuthStore((s) => s.setAuthenticated);
  const setFirstRun = useAuthStore((s) => s.setFirstRun);

  const now = new Date();
  const timeStr = now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = now.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (loading) return;

    if (isFirstRun) {
      if (password !== confirm) { setError('两次密码不一致'); return; }
      if (password.length < 4) { setError('密码至少4位'); return; }
      setLoading(true);
      const r = await authApi.setPassword(password);
      if (r.ok) {
        const lr = await authApi.login(password);
        if (lr.ok) {
          setFirstRun(false);
          setAuthenticated(true, lr.token);
        }
      } else {
        setError(r.error ?? '设置失败');
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    const r = await authApi.login(password);
    if (r.ok) {
      setAuthenticated(true, r.token);
    } else {
      setError('密码错误，请重试');
      setPassword('');
      inputRef.current?.focus();
    }
    setLoading(false);
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9000,
        background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 40%, #0a3d6b 100%)',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
        color: 'white',
      }}
    >
      {/* Time & Date */}
      <div className="login-in" style={{ textAlign: 'center', marginBottom: 48, animationDelay: '0s' }}>
        <div style={{ fontSize: 72, fontWeight: 300, letterSpacing: '-2px', lineHeight: 1 }}>{timeStr}</div>
        <div style={{ fontSize: 18, marginTop: 8, opacity: 0.85 }}>{dateStr}</div>
      </div>

      {/* User Avatar */}
      <div className="login-in" style={{ animationDelay: '0.1s', textAlign: 'center', marginBottom: 24 }}>
        <div style={{
          width: 72, height: 72, borderRadius: '50%',
          background: 'rgba(255,255,255,0.2)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 36, margin: '0 auto 12px',
          border: '2px solid rgba(255,255,255,0.3)',
        }}>👤</div>
        <div style={{ fontSize: 16, fontWeight: 500 }}>User</div>
      </div>

      {/* Login form */}
      <form
        className="login-in"
        onSubmit={handleSubmit}
        style={{ animationDelay: '0.2s', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: 280 }}
      >
        {isFirstRun && (
          <div style={{ textAlign: 'center', fontSize: 13, opacity: 0.8, marginBottom: 4 }}>
            欢迎使用 PageOS！请设置您的登录密码
          </div>
        )}

        {bootError && (
          <div style={{
            textAlign: 'center', fontSize: 12, color: '#ffb3b3',
            background: 'rgba(255,80,80,0.15)', padding: '6px 10px',
            borderRadius: 6, marginBottom: 4, maxWidth: 280, wordBreak: 'break-word',
          }}>
            ⚠️ 后端不可用：{bootError}
          </div>
        )}

        <div style={{ position: 'relative', width: '100%' }}>
          <input
            ref={inputRef}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={isFirstRun ? '设置密码' : '输入密码'}
            autoFocus
            style={{
              width: '100%', padding: '10px 44px 10px 16px',
              borderRadius: 24, border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(12px)',
              color: 'white', fontSize: 16, outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)',
              width: 36, height: 36, borderRadius: '50%',
              background: password ? '#0078d4' : 'rgba(255,255,255,0.2)',
              border: 'none', cursor: 'pointer', color: 'white',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 16,
            }}
          >
            →
          </button>
        </div>

        {isFirstRun && (
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="确认密码"
            style={{
              width: '100%', padding: '10px 16px',
              borderRadius: 24, border: '1px solid rgba(255,255,255,0.3)',
              background: 'rgba(255,255,255,0.15)',
              backdropFilter: 'blur(12px)',
              color: 'white', fontSize: 16, outline: 'none',
            }}
          />
        )}

        {error && (
          <div style={{ color: '#ff8080', fontSize: 13, textAlign: 'center' }}>{error}</div>
        )}

        {!isFirstRun && (
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 4 }}>
            按 Enter 或点击箭头登录
          </div>
        )}
      </form>

      {/* Background blur circles decoration */}
      <div style={{
        position: 'absolute', width: 400, height: 400,
        borderRadius: '50%', background: 'rgba(0,120,212,0.12)',
        filter: 'blur(80px)', top: '10%', left: '5%', pointerEvents: 'none',
      }} />
      <div style={{
        position: 'absolute', width: 300, height: 300,
        borderRadius: '50%', background: 'rgba(100,0,200,0.08)',
        filter: 'blur(60px)', bottom: '15%', right: '10%', pointerEvents: 'none',
      }} />
    </div>
  );
};
