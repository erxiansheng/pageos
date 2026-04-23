import React, { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX, Wifi, WifiOff, Bell, Save, Settings as SettingsIcon, Trash2 } from 'lucide-react';
import { useSystemStore } from '@/store/system.store';
import { settingsApi } from '@/api/settings.api';
import { useOpenApp } from '@/hooks/useOpenApp';
import { readSyncHistory, clearSyncHistory, subscribeSyncHistory, type SyncHistoryEntry } from '@/lib/syncHistory';

type Panel = 'volume' | 'network' | 'clock' | 'notif' | null;

export const SystemTray: React.FC = () => {
  const [time, setTime] = useState(new Date());
  const [panel, setPanel] = useState<Panel>(null);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const settings = useSystemStore((s) => s.settings);
  const setSettings = useSystemStore((s) => s.setSettings);
  const addNotification = useSystemStore((s) => s.addNotification);
  const openApp = useOpenApp();
  const [history, setHistory] = useState<SyncHistoryEntry[]>(() => readSyncHistory());

  useEffect(() => subscribeSyncHistory(setHistory), []);

  useEffect(() => {
    const t = setInterval(() => setTime(new Date()), 1000);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Close panels on outside click
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element;
      if (!t.closest('.tray-flyout') && !containerRef.current?.contains(t)) setPanel(null);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [panel]);

  const timeStr = time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = time.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });

  const muted = settings.volume === 0;

  const setVolume = (v: number) => {
    setSettings({ volume: v });
    document.querySelectorAll('audio,video').forEach((el) => {
      (el as HTMLMediaElement).volume = v / 100;
    });
  };
  const toggleMute = () => setVolume(muted ? 60 : 0);

  const saveAll = async () => {
    setSaving(true);
    setSaveMsg(null);
    const ok = await settingsApi.set(settings);
    setSaving(false);
    setSaveMsg(ok ? '已保存到云端' : '保存失败');
    if (ok) addNotification({ title: '设置已同步', body: '当前所有偏好设置已保存', type: 'success' });
    else addNotification({ title: '保存失败', body: '请检查网络连接或登录状态', type: 'error' });
    setTimeout(() => setSaveMsg(null), 2500);
  };

  return (
    <div ref={containerRef} style={{ display: 'flex', alignItems: 'center', gap: 4, paddingRight: 8 }}>
      <button className="taskbar-icon" style={{ width: 32 }} title={isOnline ? '已连接' : '未连接'}
        onClick={() => setPanel(panel === 'network' ? null : 'network')}>
        {isOnline ? <Wifi size={15} color="white" /> : <WifiOff size={15} color="white" />}
      </button>

      <button className="taskbar-icon" style={{ width: 32 }} title="音量"
        onClick={() => setPanel(panel === 'volume' ? null : 'volume')}>
        {muted ? <VolumeX size={15} color="white" /> : <Volume2 size={15} color="white" />}
      </button>

      <button
        className="taskbar-icon"
        style={{ width: 'auto', padding: '0 8px', flexDirection: 'column', gap: 0, height: 40, justifyContent: 'center' }}
        onClick={() => setPanel(panel === 'clock' ? null : 'clock')}
      >
        <span style={{ color: 'white', fontSize: 12, lineHeight: '16px' }}>{timeStr}</span>
        <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 10, lineHeight: '13px' }}>{dateStr}</span>
      </button>

      <button
        className="taskbar-icon"
        style={{ width: 32, position: 'relative' }}
        title="通知 / 同步记录"
        onClick={() => setPanel(panel === 'notif' ? null : 'notif')}
      >
        <Bell size={15} color="white" />
        {history.length > 0 && (
          <span style={{
            position: 'absolute', top: 4, right: 2,
            background: history[0]?.ok ? '#0f7b0f' : '#c42b1c',
            color: 'white', fontSize: 9, lineHeight: '12px',
            borderRadius: 7, minWidth: 14, height: 14,
            padding: '0 3px', fontWeight: 600,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>{history.length}</span>
        )}
      </button>

      {/* Volume panel */}
      {panel === 'volume' && (
        <div className="tray-flyout">
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>系统音量</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={toggleMute} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit' }}>
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input type="range" min={0} max={100} value={settings.volume}
              onChange={(e) => setVolume(parseInt(e.target.value, 10))}
              style={{ flex: 1, accentColor: 'var(--win-accent)' }} />
            <span style={{ fontSize: 12, minWidth: 28, textAlign: 'right' }}>{settings.volume}</span>
          </div>
          <div style={{ marginTop: 10, fontSize: 11, opacity: 0.7 }}>
            * 音量将作用于所有打开的音频/视频元素
          </div>
        </div>
      )}

      {/* Network panel */}
      {panel === 'network' && (
        <div className="tray-flyout">
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>网络与同步</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', background: 'rgba(0,120,212,0.1)', borderRadius: 6 }}>
            {isOnline ? <Wifi size={18} color="var(--win-accent)" /> : <WifiOff size={18} color="#c42b1c" />}
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 12, fontWeight: 500 }}>{isOnline ? '互联网' : '已断开连接'}</div>
              <div style={{ fontSize: 11, opacity: 0.65 }}>
                {isOnline ? '云端同步可用' : '更改将仅保存在本地'}
              </div>
            </div>
          </div>

          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--win-surface-stroke)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>云端配置</div>
            <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 8 }}>
              将本地的主题、音量、AI 配置等同步到 KV 存储。
            </div>
            <button onClick={saveAll} disabled={saving || !isOnline}
              style={{
                width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                padding: '6px 10px', borderRadius: 4, border: 'none',
                background: 'var(--win-accent)', color: 'white', cursor: saving || !isOnline ? 'not-allowed' : 'pointer',
                fontSize: 12, opacity: saving || !isOnline ? 0.6 : 1,
              }}>
              <Save size={13} />{saving ? '正在保存…' : '立即同步设置'}
            </button>
            {saveMsg && <div style={{ marginTop: 8, fontSize: 11, color: saveMsg.includes('失败') ? '#c42b1c' : '#107c10' }}>{saveMsg}</div>}
          </div>

          <button
            onClick={() => { setPanel(null); openApp('settings'); }}
            style={{
              marginTop: 10, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
              padding: '5px 10px', borderRadius: 4, border: '1px solid var(--win-surface-stroke)',
              background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 12,
            }}>
            <SettingsIcon size={12} />打开设置
          </button>
        </div>
      )}

      {/* Notification / sync history panel */}
      {panel === 'notif' && (
        <div className="tray-flyout" style={{ width: 340 }}>
          <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>同步记录（最近 {history.length} 条 · 仅本地）</span>
            <button title="清空" onClick={() => clearSyncHistory()}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'inherit', padding: 2 }}>
              <Trash2 size={13} />
            </button>
          </div>
          {history.length === 0 ? (
            <div style={{ padding: '20px 0', textAlign: 'center', fontSize: 12, opacity: 0.6 }}>
              暂无同步记录
            </div>
          ) : (
            <div style={{ maxHeight: 320, overflowY: 'auto', margin: '0 -4px' }}>
              {history.map((h, i) => (
                <div key={i} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '6px 6px', borderBottom: '1px solid var(--win-surface-stroke)',
                }}>
                  <span style={{
                    width: 8, height: 8, borderRadius: 4, flexShrink: 0,
                    background: h.ok ? '#0f7b0f' : '#c42b1c',
                  }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12 }}>
                      {h.ok ? '同步成功' : '同步失败'} · {h.trigger === 'manual' ? '手动' : '自动'}
                    </div>
                    <div style={{ fontSize: 11, opacity: 0.7 }}>
                      {new Date(h.at).toLocaleString('zh-CN')}{h.detail ? ` · ${h.detail}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Clock / calendar panel */}
      {panel === 'clock' && (
        <div className="tray-flyout">
          <div style={{ textAlign: 'center', marginBottom: 8 }}>
            <div style={{ fontSize: 36, fontWeight: 300 }}>{timeStr}</div>
            <div style={{ fontSize: 13, opacity: 0.8 }}>
              {time.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })}
            </div>
          </div>
          <MiniCalendar date={time} />
        </div>
      )}
    </div>
  );
};

const MiniCalendar: React.FC<{ date: Date }> = ({ date }) => {
  const year = date.getFullYear(); const month = date.getMonth(); const today = date.getDate();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const days: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(i);

  return (
    <div>
      <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 500, marginBottom: 8 }}>
        {year}年{month + 1}月
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, textAlign: 'center' }}>
        {['日','一','二','三','四','五','六'].map((d) => (
          <div key={d} style={{ fontSize: 11, opacity: 0.5, padding: '2px 0' }}>{d}</div>
        ))}
        {days.map((d, i) => (
          <div key={i} style={{
            padding: '4px 2px', fontSize: 12, borderRadius: 4,
            background: d === today ? 'var(--win-accent)' : undefined,
            color: d === today ? 'white' : d ? 'var(--win-text)' : undefined,
            fontWeight: d === today ? 600 : undefined,
          }}>
            {d ?? ''}
          </div>
        ))}
      </div>
    </div>
  );
};
