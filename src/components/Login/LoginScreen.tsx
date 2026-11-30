import { useEffect, useState, type FormEvent } from 'react';
import { authApi } from '@/api/auth.api';
import { useAuthStore } from '@/store/auth.store';

export function LoginScreen() {
  const [ready, setReady] = useState(false);
  const [firstRun, setFirstRun] = useState(false);
  const [password, setPassword] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { closeLogin, setAuthenticated } = useAuthStore();

  useEffect(() => {
    let active = true;
    void authApi.verify().then(result => {
      if (!active) return;
      if (result.ok) { setAuthenticated(result.token); return; }
      if (result.error) { setError('同步服务当前不可用。桌面和本机文件仍可使用。'); return; }
      setFirstRun(result.isFirstRun === true);
      setReady(true);
    });
    return () => { active = false; };
  }, [setAuthenticated]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!ready || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      if (firstRun) {
        const result = await authApi.setPassword(password, setupKey);
        if (!result.ok) { setError('初始化失败，请确认管理员初始化密钥。'); return; }
        setFirstRun(false);
      }
      const result = await authApi.login(password);
      if (!result.ok) { setError('登录失败，请检查同步密码。'); return; }
      setAuthenticated(result.token);
    } catch {
      setError('同步服务当前不可用，请稍后重试。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="sync-login-backdrop" onKeyDown={event => { if (event.key === 'Escape' && !submitting) closeLogin(); }}>
      <form className="sync-login" aria-modal="true" role="dialog" aria-labelledby="sync-login-title" onSubmit={submit}>
        <h2 id="sync-login-title">{firstRun ? '初始化云端同步' : '登录云端同步'}</h2>
        <p>登录后可同步 PageOS 文件和系统偏好。本机编辑仍会直接保存到浏览器。</p>
        {ready && <>
          {firstRun && <label>管理员初始化密钥<input type="password" autoComplete="off" required value={setupKey} onChange={event => setSetupKey(event.target.value)} /></label>}
          <label>同步密码<input autoFocus type="password" autoComplete={firstRun ? 'new-password' : 'current-password'} required
            minLength={firstRun ? 8 : undefined} value={password} onChange={event => setPassword(event.target.value)} /></label>
        </>}
        {error && <p role="alert" className="sync-login-error">{error}</p>}
        {!ready && !error && <p role="status">正在连接同步服务…</p>}
        <div className="sync-login-actions">
          <button type="button" className="app-toolbar-btn" onClick={closeLogin} disabled={submitting}>继续离线使用</button>
          <button type="submit" className="app-toolbar-btn primary" disabled={!ready || submitting}>{submitting ? '正在登录…' : '登录并同步'}</button>
        </div>
      </form>
    </div>
  );
}
