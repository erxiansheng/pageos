import React, { useEffect, useState } from 'react';
import type { AppProps } from '@/types/app.types';
import { Plus, Trash2, Palette, Search } from 'lucide-react';

interface StickyNote {
  id: string;
  title: string;
  content: string;
  color: string;
  pinned: boolean;
  updatedAt: number;
}

const STORAGE_KEY = 'pageos:sticky-notes';

const COLORS = [
  { name: '黄', value: '#fff59d' },
  { name: '粉', value: '#f8bbd0' },
  { name: '蓝', value: '#bbdefb' },
  { name: '绿', value: '#c8e6c9' },
  { name: '紫', value: '#e1bee7' },
  { name: '橙', value: '#ffcc80' },
];

function loadNotes(): StickyNote[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveNotes(notes: StickyNote[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    /* quota exceeded - silently ignore */
  }
}

export const StickyNotes: React.FC<AppProps> = () => {
  const [notes, setNotes] = useState<StickyNote[]>(() => loadNotes());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => { saveNotes(notes); }, [notes]);

  const sorted = [...notes].sort((a, b) =>
    (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt
  );
  const filtered = sorted.filter(n =>
    !search ||
    n.title.toLowerCase().includes(search.toLowerCase()) ||
    n.content.toLowerCase().includes(search.toLowerCase())
  );
  const active = notes.find(n => n.id === activeId) ?? filtered[0] ?? null;

  const create = () => {
    const id = crypto.randomUUID();
    const note: StickyNote = {
      id, title: '新便签', content: '',
      color: COLORS[Math.floor(Math.random() * COLORS.length)].value,
      pinned: false, updatedAt: Date.now(),
    };
    setNotes(prev => [note, ...prev]);
    setActiveId(id);
  };

  const update = (id: string, patch: Partial<StickyNote>) => {
    setNotes(prev => prev.map(n => n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n));
  };

  const remove = (id: string) => {
    if (!confirm('确定删除这个便签？')) return;
    setNotes(prev => prev.filter(n => n.id !== id));
    if (activeId === id) setActiveId(null);
  };

  return (
    <div style={{ display: 'flex', height: '100%', background: 'var(--win-surface)' }}>
      {/* Sidebar */}
      <div style={{ width: 240, borderRight: '1px solid var(--win-surface-stroke)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '8px 10px', display: 'flex', gap: 6, borderBottom: '1px solid var(--win-surface-stroke)' }}>
          <button
            onClick={create}
            className="btn-accent"
            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 12, padding: '6px 8px' }}
          >
            <Plus size={14} /> 新建
          </button>
        </div>
        <div style={{ padding: '6px 10px', display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(0,0,0,0.04)' }}>
          <Search size={12} style={{ opacity: 0.5 }} />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="搜索便签..."
            style={{ border: 'none', background: 'transparent', flex: 1, outline: 'none', fontSize: 12 }}
          />
        </div>
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {filtered.length === 0 && (
            <div style={{ padding: 20, color: 'var(--win-text-secondary)', fontSize: 12, textAlign: 'center' }}>
              {notes.length === 0 ? '暂无便签，点击"新建"开始' : '无匹配结果'}
            </div>
          )}
          {filtered.map(n => (
            <div
              key={n.id}
              onClick={() => setActiveId(n.id)}
              style={{
                padding: '10px 12px',
                borderLeft: active?.id === n.id ? '3px solid var(--win-accent)' : '3px solid transparent',
                background: active?.id === n.id ? 'rgba(0,120,212,0.08)' : 'transparent',
                cursor: 'pointer',
                borderBottom: '1px solid var(--win-surface-stroke)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{
                  display: 'inline-block', width: 8, height: 8, borderRadius: 4,
                  background: n.color, flexShrink: 0,
                }} />
                <span style={{
                  fontSize: 13, fontWeight: 500, color: 'var(--win-text)',
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1,
                }}>
                  {n.pinned && '📌 '}{n.title || '无标题'}
                </span>
              </div>
              <div style={{
                fontSize: 11, color: 'var(--win-text-secondary)', marginTop: 2,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {n.content.split('\n')[0] || '空'}
              </div>
              <div style={{ fontSize: 10, color: 'var(--win-text-secondary)', marginTop: 4, opacity: 0.7 }}>
                {new Date(n.updatedAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          ))}
        </div>
        <div style={{ padding: '6px 10px', borderTop: '1px solid var(--win-surface-stroke)', fontSize: 11, color: 'var(--win-text-secondary)' }}>
          共 {notes.length} 条
        </div>
      </div>

      {/* Editor */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: active?.color ?? '#fafafa' }}>
        {!active ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, color: 'var(--win-text-secondary)' }}>
            <span style={{ fontSize: 64 }}>📝</span>
            <span>选择或新建一个便签开始编辑</span>
          </div>
        ) : (
          <>
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
              borderBottom: '1px solid rgba(0,0,0,0.08)', background: 'rgba(255,255,255,0.4)',
            }}>
              <input
                value={active.title}
                onChange={e => update(active.id, { title: e.target.value })}
                placeholder="标题"
                style={{
                  flex: 1, border: 'none', background: 'transparent',
                  outline: 'none', fontSize: 16, fontWeight: 600, color: '#222',
                }}
              />
              <button
                onClick={() => update(active.id, { pinned: !active.pinned })}
                title={active.pinned ? '取消置顶' : '置顶'}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 4, fontSize: 14 }}
              >
                {active.pinned ? '📌' : '📍'}
              </button>
              <div style={{ position: 'relative' }}>
                <details style={{ position: 'relative' }}>
                  <summary style={{ cursor: 'pointer', listStyle: 'none', padding: 4, color: '#444' }}>
                    <Palette size={14} />
                  </summary>
                  <div style={{
                    position: 'absolute', right: 0, top: 28, zIndex: 10,
                    background: 'white', boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
                    borderRadius: 6, padding: 6, display: 'flex', gap: 4,
                  }}>
                    {COLORS.map(c => (
                      <button
                        key={c.value}
                        onClick={() => update(active.id, { color: c.value })}
                        title={c.name}
                        style={{
                          width: 24, height: 24, borderRadius: 12, border: active.color === c.value ? '2px solid #333' : '1px solid rgba(0,0,0,0.15)',
                          background: c.value, cursor: 'pointer',
                        }}
                      />
                    ))}
                  </div>
                </details>
              </div>
              <button
                onClick={() => remove(active.id)}
                title="删除"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 4, color: '#c42b1c' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
            <textarea
              value={active.content}
              onChange={e => update(active.id, { content: e.target.value })}
              placeholder="开始记录..."
              style={{
                flex: 1, border: 'none', background: 'transparent', outline: 'none',
                padding: '14px 16px', fontSize: 14, lineHeight: 1.6, color: '#222',
                fontFamily: '"Segoe UI", system-ui, sans-serif', resize: 'none',
              }}
            />
            <div style={{
              padding: '6px 12px', fontSize: 11, color: '#666',
              borderTop: '1px solid rgba(0,0,0,0.06)', background: 'rgba(255,255,255,0.3)',
              display: 'flex', justifyContent: 'space-between',
            }}>
              <span>{active.content.length} 字符</span>
              <span>更新于 {new Date(active.updatedAt).toLocaleString('zh-CN')}</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
