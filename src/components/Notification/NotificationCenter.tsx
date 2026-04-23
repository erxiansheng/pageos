import React, { useEffect, useState } from 'react';
import { useSystemStore } from '@/store/system.store';
import { History, Trash2, X } from 'lucide-react';
import { readSyncHistory, clearSyncHistory, subscribeSyncHistory, type SyncHistoryEntry } from '@/lib/syncHistory';

export const NotificationCenter: React.FC = () => {
  const { notifications, removeNotification } = useSystemStore();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<SyncHistoryEntry[]>(() => readSyncHistory());

  useEffect(() => subscribeSyncHistory(setHistory), []);

  return (
    <>
      {/* Floating sync-history button (above the taskbar, to the right) */}
      <button
        title="同步记录"
        onClick={() => setHistoryOpen((v) => !v)}
        style={{
          position: 'fixed', bottom: 56, right: 12, width: 32, height: 32,
          borderRadius: 16, border: '1px solid var(--win-surface-stroke)',
          background: 'var(--win-surface)', cursor: 'pointer', zIndex: 9899,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: 'var(--win-text)', boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        }}
      >
        <History size={14} />
        {history.length > 0 && (
          <span style={{
            position: 'absolute', top: -4, right: -4,
            background: history[0]?.ok ? '#0f7b0f' : '#c42b1c',
            color: 'white', fontSize: 9, borderRadius: 8,
            minWidth: 14, height: 14, display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: '0 3px',
          }}>{history.length}</span>
        )}
      </button>

      {/* History popover */}
      {historyOpen && (
        <>
          <div onClick={() => setHistoryOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 9897 }} />
          <div style={{
            position: 'fixed', bottom: 96, right: 12, width: 340,
            maxHeight: 360, overflowY: 'auto',
            background: 'var(--win-surface)',
            backdropFilter: 'var(--win-blur)',
            WebkitBackdropFilter: 'var(--win-blur)',
            border: '1px solid var(--win-surface-stroke)',
            borderRadius: 10, boxShadow: '0 8px 32px rgba(0,0,0,0.2)',
            zIndex: 9898, padding: 8,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', padding: '4px 8px 8px', borderBottom: '1px solid var(--win-surface-stroke)' }}>
              <span style={{ fontWeight: 600, fontSize: 13, color: 'var(--win-text)', flex: 1 }}>
                同步记录（最近 {history.length} 条 / 仅本地）
              </span>
              <button title="清空" onClick={() => clearSyncHistory()}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text-secondary)', padding: 2 }}>
                <Trash2 size={13} />
              </button>
              <button title="关闭" onClick={() => setHistoryOpen(false)}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text-secondary)', padding: 2 }}>
                <X size={13} />
              </button>
            </div>
            {history.length === 0 ? (
              <div style={{ padding: 24, textAlign: 'center', fontSize: 12, color: 'var(--win-text-secondary)' }}>
                暂无同步记录
              </div>
            ) : history.map((h, i) => (
              <div key={i} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '6px 10px', borderBottom: '1px solid var(--win-surface-stroke)',
              }}>
                <span style={{
                  width: 8, height: 8, borderRadius: 4,
                  background: h.ok ? '#0f7b0f' : '#c42b1c',
                }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--win-text)' }}>
                    {h.ok ? '同步成功' : '同步失败'} · {h.trigger === 'manual' ? '手动' : '自动'}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--win-text-secondary)' }}>
                    {new Date(h.at).toLocaleString('zh-CN')}{h.detail ? ` · ${h.detail}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Toast notifications */}
      <div style={{
        position: 'fixed', bottom: 96, right: 12,
        display: 'flex', flexDirection: 'column', gap: 8,
        zIndex: 9900, pointerEvents: 'none',
      }}>
        {notifications.map((n) => (
          <div
            key={n.id}
            className="notif-in"
            style={{
              pointerEvents: 'auto',
              width: 320,
              background: 'var(--win-surface)',
              backdropFilter: 'var(--win-blur)',
              WebkitBackdropFilter: 'var(--win-blur)',
              border: '1px solid var(--win-surface-stroke)',
              borderRadius: 8,
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)',
              padding: '12px 14px',
              display: 'flex', gap: 10, alignItems: 'flex-start',
              borderLeft: `3px solid ${
                n.type === 'error' ? '#c42b1c'
                : n.type === 'warning' ? '#f7a800'
                : n.type === 'success' ? '#0f7b0f'
                : '#0078d4'
              }`,
            }}
          >
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--win-text)' }}>{n.title}</div>
              {n.body && <div style={{ fontSize: 12, color: 'var(--win-text-secondary)', marginTop: 2 }}>{n.body}</div>}
            </div>
            <button
              onClick={() => removeNotification(n.id)}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--win-text-secondary)', padding: 2 }}
            >
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
};
