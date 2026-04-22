import React, { useState, useEffect } from 'react';

export const SystemTray: React.FC = () => {
  const [time, setTime] = useState(new Date());
  const [showPanel, setShowPanel] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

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

  const timeStr = time.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = time.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingRight: 8 }}>
      {/* Network */}
      <button className="taskbar-icon" style={{ width: 32 }} title={isOnline ? '已连接' : '未连接'}>
        <span style={{ fontSize: 14 }}>{isOnline ? '📶' : '📵'}</span>
      </button>

      {/* Volume */}
      <button className="taskbar-icon" style={{ width: 32 }} title="音量">
        <span style={{ fontSize: 14 }}>🔊</span>
      </button>

      {/* Clock */}
      <button
        className="taskbar-icon"
        style={{ width: 'auto', padding: '0 8px', flexDirection: 'column', gap: 0, height: 40, justifyContent: 'center' }}
        onClick={() => setShowPanel((v) => !v)}
      >
        <span style={{ color: 'white', fontSize: 12, lineHeight: '16px' }}>{timeStr}</span>
        <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: 10, lineHeight: '13px' }}>{dateStr}</span>
      </button>

      {/* Notification icon */}
      <button className="taskbar-icon" style={{ width: 32 }} title="通知">
        <span style={{ fontSize: 14 }}>🔔</span>
      </button>

      {/* Calendar panel */}
      {showPanel && (
        <div
          style={{
            position: 'fixed', bottom: 54, right: 8,
            width: 280, background: 'var(--win-surface)',
            backdropFilter: 'var(--win-blur)', WebkitBackdropFilter: 'var(--win-blur)',
            border: '1px solid var(--win-surface-stroke)',
            borderRadius: 8, padding: 16,
            boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
            zIndex: 9001, color: 'var(--win-text)',
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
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
  const year = date.getFullYear();
  const month = date.getMonth();
  const today = date.getDate();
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
            padding: '4px 2px', fontSize: 12, borderRadius: 4, cursor: d ? 'default' : undefined,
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
