import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { AppProps } from '@/types/app.types';
import { modal } from '@/components/Modal/Modal';
import {
  Plus, Search, Trash2, Star, Bold, Italic, Underline, List as ListIcon,
  ListOrdered, Heading1, Heading2, Heading3, Image as ImageIcon, Link2,
  Folder, BookOpen, Tag as TagIcon, RotateCcw,
} from 'lucide-react';

interface Note {
  id: string;
  title: string;
  content: string; // HTML
  notebook: string;
  tags: string[];
  starred: boolean;
  trashed: boolean;
  createdAt: number;
  modifiedAt: number;
}

const STORAGE = 'pageos:notes:v2';
const NB_STORAGE = 'pageos:notes:notebooks';
const FONT_SIZE_OPTIONS = [
  { label: '12', value: '2' },
  { label: '15', value: '3' },
  { label: '18', value: '4' },
  { label: '24', value: '5' },
  { label: '32', value: '6' },
  { label: '48', value: '7' },
];

function loadNotes(): Note[] {
  try { return JSON.parse(localStorage.getItem(STORAGE) ?? '[]'); } catch { return []; }
}
function saveNotes(notes: Note[]): boolean {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(notes));
    return true;
  } catch {
    return false;
  }
}
function loadNotebooks(): string[] {
  try {
    const raw = localStorage.getItem(NB_STORAGE);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return ['默认笔记本', '工作', '学习', '生活'];
}

type FilterMode = { type: 'all' } | { type: 'starred' } | { type: 'trash' } | { type: 'notebook'; name: string } | { type: 'tag'; name: string };

export const StickyNotes: React.FC<AppProps> = () => {
  const [notes, setNotes] = useState<Note[]>(() => loadNotes());
  const [notebooks, setNotebooks] = useState<string[]>(() => loadNotebooks());
  const [filter, setFilter] = useState<FilterMode>({ type: 'all' });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'modified' | 'created' | 'title'>('modified');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'failed'>('saved');
  const editorRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<Range | null>(null);

  useEffect(() => {
    setSaveState('saving');
    const ok = saveNotes(notes);
    setSaveState(ok ? 'saved' : 'failed');
  }, [notes]);
  useEffect(() => { localStorage.setItem(NB_STORAGE, JSON.stringify(notebooks)); }, [notebooks]);

  const allTags = useMemo(() => {
    const s = new Set<string>();
    notes.forEach(n => !n.trashed && n.tags.forEach(t => s.add(t)));
    return Array.from(s).sort();
  }, [notes]);

  const filtered = useMemo(() => {
    let list = notes;
    if (filter.type === 'all') list = list.filter(n => !n.trashed);
    else if (filter.type === 'starred') list = list.filter(n => !n.trashed && n.starred);
    else if (filter.type === 'trash') list = list.filter(n => n.trashed);
    else if (filter.type === 'notebook') list = list.filter(n => !n.trashed && n.notebook === filter.name);
    else if (filter.type === 'tag') list = list.filter(n => !n.trashed && n.tags.includes(filter.name));
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(n => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q));
    }
    list = [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'created') return b.createdAt - a.createdAt;
      return b.modifiedAt - a.modifiedAt;
    });
    return list;
  }, [notes, filter, search, sortBy]);

  const active = notes.find(n => n.id === activeId) ?? null;

  // Keep editor content synced when switching notes (without dispatching cursor jumps mid-typing)
  useEffect(() => {
    if (editorRef.current && active) {
      if (editorRef.current.innerHTML !== active.content) {
        editorRef.current.innerHTML = active.content;
      }
    }
  }, [activeId, active?.id]);

  const createNote = () => {
    const nb = filter.type === 'notebook' ? filter.name : (notebooks[0] ?? '默认笔记本');
    const note: Note = {
      id: crypto.randomUUID(), title: '无标题笔记', content: '',
      notebook: nb, tags: [], starred: false, trashed: false,
      createdAt: Date.now(), modifiedAt: Date.now(),
    };
    setNotes(n => [note, ...n]);
    setActiveId(note.id);
  };

  const updateActive = (patch: Partial<Note>) => {
    if (!active) return;
    setNotes(arr => arr.map(n => n.id === active.id ? { ...n, ...patch, modifiedAt: Date.now() } : n));
  };

  const updateEditorContent = (html: string) => {
    if (!active || active.trashed) return;
    updateActive({ content: html });
  };

  const trashNote = (id: string) => {
    setNotes(arr => arr.map(n => n.id === id ? { ...n, trashed: true, modifiedAt: Date.now() } : n));
    if (activeId === id) setActiveId(null);
  };
  const restoreNote = (id: string) => {
    setNotes(arr => arr.map(n => n.id === id ? { ...n, trashed: false, modifiedAt: Date.now() } : n));
  };
  const purgeNote = async (id: string) => {
    if (!(await modal.confirm('永久删除该笔记？', { title: '删除', danger: true, okText: '删除' }))) return;
    setNotes(arr => arr.filter(n => n.id !== id));
    if (activeId === id) setActiveId(null);
  };

  const saveEditorSelection = () => {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    const node = selection.anchorNode;
    if (node && editor.contains(node)) selectionRef.current = selection.getRangeAt(0).cloneRange();
  };

  const restoreEditorSelection = () => {
    const range = selectionRef.current;
    if (!range || !editorRef.current) return;
    const selection = window.getSelection();
    if (!selection) return;
    editorRef.current.focus();
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const exec = (cmd: string, val?: string) => {
    restoreEditorSelection();
    document.execCommand(cmd, false, val);
    saveEditorSelection();
    if (editorRef.current && active) updateActive({ content: editorRef.current.innerHTML });
  };

  const insertImage = async () => {
    const url = await modal.prompt('输入图片 URL（或粘贴 data: 链接）：', '', { title: '插入图片' });
    if (url) exec('insertImage', url);
  };

  const insertLink = async () => {
    const url = await modal.prompt('输入链接 URL：', '', { title: '插入链接' });
    if (url) exec('createLink', url);
  };

  const addTag = async () => {
    if (!active) return;
    const t = await modal.prompt('输入标签名称：', '', { title: '添加标签' });
    if (t && !active.tags.includes(t)) updateActive({ tags: [...active.tags, t] });
  };
  const removeTag = (t: string) => {
    if (!active) return;
    updateActive({ tags: active.tags.filter(x => x !== t) });
  };

  const addNotebook = async () => {
    const name = await modal.prompt('输入笔记本名称：', '', { title: '新建笔记本' });
    if (!name || notebooks.includes(name)) return;
    setNotebooks(nb => [...nb, name]);
  };

  const fmt = (ts: number) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${(d.getMonth()+1).toString().padStart(2,'0')}-${d.getDate().toString().padStart(2,'0')} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
  };

  const stripHtml = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  return (
    <div style={{ display: 'flex', height: '100%', background: 'linear-gradient(135deg, #f8fafc 0%, #eef6f3 100%)', color: '#263238', fontSize: 13, padding: 8, gap: 8 }}>
      {/* Left categories */}
      <div style={{ width: 190, background: '#17212b', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8, overflowY: 'auto', padding: '10px 0', boxShadow: '0 10px 24px rgba(15,23,42,0.18)' }}>
        <Cat icon={<BookOpen size={14} />} label="全部笔记" active={filter.type === 'all'} onClick={() => setFilter({ type: 'all' })} count={notes.filter(n => !n.trashed).length} />
        <Cat icon={<Star size={14} />} label="星标" active={filter.type === 'starred'} onClick={() => setFilter({ type: 'starred' })} count={notes.filter(n => !n.trashed && n.starred).length} />
        <Cat icon={<Trash2 size={14} />} label="回收站" active={filter.type === 'trash'} onClick={() => setFilter({ type: 'trash' })} count={notes.filter(n => n.trashed).length} />

        <SectionTitle label="笔记本" action={<button onClick={addNotebook} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888' }}><Plus size={12} /></button>} />
        {notebooks.map(nb => (
          <Cat key={nb} icon={<Folder size={14} />} label={nb} active={filter.type === 'notebook' && filter.name === nb}
            onClick={() => setFilter({ type: 'notebook', name: nb })}
            count={notes.filter(n => !n.trashed && n.notebook === nb).length} />
        ))}

        <SectionTitle label="标签" />
        {allTags.length === 0 && <div style={{ padding: '4px 16px', fontSize: 11, color: '#aaa' }}>暂无标签</div>}
        {allTags.map(t => (
          <Cat key={t} icon={<TagIcon size={14} />} label={t} active={filter.type === 'tag' && filter.name === t}
            onClick={() => setFilter({ type: 'tag', name: t })}
            count={notes.filter(n => !n.trashed && n.tags.includes(t)).length} />
        ))}
      </div>

      {/* Note list */}
      <div style={{ width: 300, background: 'rgba(255,255,255,0.84)', border: '1px solid rgba(15,23,42,0.08)', borderRadius: 8, display: 'flex', flexDirection: 'column', overflow: 'hidden', boxShadow: '0 10px 28px rgba(15,23,42,0.10)' }}>
        <div style={{ padding: 10, display: 'flex', gap: 8, borderBottom: '1px solid #e6ebf0' }}>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', background: '#f8fafc', border: '1px solid #d9e2ec', borderRadius: 6, padding: '0 8px' }}>
            <Search size={12} color="#64748b" />
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索笔记"
              style={{ flex: 1, border: 'none', outline: 'none', padding: '6px 4px', fontSize: 12, background: 'transparent' }} />
          </div>
          <button onClick={createNote} title="新建笔记"
            style={{ background: '#16a34a', color: 'white', border: 'none', borderRadius: 6, padding: '0 10px', cursor: 'pointer', boxShadow: '0 4px 10px rgba(22,163,74,0.25)' }}>
            <Plus size={14} />
          </button>
        </div>
        <div style={{ padding: '6px 10px', borderBottom: '1px solid #e6ebf0', fontSize: 11, color: '#64748b', display: 'flex', gap: 6, alignItems: 'center' }}>
          <span>共 {filtered.length} 条</span>
          <div style={{ flex: 1 }} />
          排序：
          <select value={sortBy} onChange={e => setSortBy(e.target.value as 'modified' | 'created' | 'title')}
            style={{ fontSize: 11, border: 'none', background: 'transparent', cursor: 'pointer' }}>
            <option value="modified">修改时间</option>
            <option value="created">创建时间</option>
            <option value="title">标题</option>
          </select>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: 8 }}>
          {filtered.length === 0 && <div style={{ padding: 24, color: '#999', textAlign: 'center', fontSize: 12 }}>暂无笔记</div>}
          {filtered.map(n => (
            <div key={n.id} onClick={() => setActiveId(n.id)}
              style={{
                padding: '11px 12px', marginBottom: 8, borderRadius: 8, cursor: 'pointer',
                background: n.id === activeId ? '#ecfdf3' : '#ffffff',
                border: n.id === activeId ? '1px solid rgba(22,163,74,0.36)' : '1px solid rgba(15,23,42,0.06)',
                boxShadow: n.id === activeId ? '0 8px 18px rgba(22,163,74,0.14)' : '0 2px 8px rgba(15,23,42,0.04)',
                transform: n.id === activeId ? 'translateY(-1px)' : undefined,
                transition: 'background 0.14s ease, box-shadow 0.14s ease, transform 0.14s ease',
              }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {n.starred && <Star size={11} fill="#ffb900" color="#ffb900" />}
                <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{n.title || '无标题'}</div>
              </div>
              <div style={{ fontSize: 11, color: '#777', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {stripHtml(n.content).slice(0, 60) || '(空白笔记)'}
              </div>
              <div style={{ fontSize: 10, color: '#aaa', marginTop: 4, display: 'flex', gap: 8 }}>
                <span>{fmt(n.modifiedAt)}</span>
                <span>·</span>
                <span>{n.notebook}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Editor */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', background: 'rgba(255,255,255,0.92)', border: '1px solid rgba(15,23,42,0.08)', borderRadius: 8, overflow: 'hidden', boxShadow: '0 12px 32px rgba(15,23,42,0.10)' }}>
        {!active ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#aaa', flexDirection: 'column', gap: 12 }}>
            <BookOpen size={64} strokeWidth={1} />
            <div>选择一篇笔记，或新建一篇笔记开始记录</div>
          </div>
        ) : (
          <>
            <div style={{ padding: '16px 26px 10px', background: 'linear-gradient(180deg, #ffffff 0%, #fbfdfc 100%)' }}>
              <input value={active.title} onChange={e => updateActive({ title: e.target.value })}
                style={{ width: '100%', fontSize: 22, fontWeight: 600, border: 'none', outline: 'none', padding: '4px 0' }} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: 11, color: '#888', flexWrap: 'wrap' }}>
                <select value={active.notebook} onChange={e => updateActive({ notebook: e.target.value })}
                  style={{ border: '1px solid #ddd', borderRadius: 3, padding: '2px 6px', fontSize: 11 }}>
                  {notebooks.map(nb => <option key={nb} value={nb}>{nb}</option>)}
                </select>
                <button onClick={() => updateActive({ starred: !active.starred })}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: active.starred ? '#ffb900' : '#888', padding: 2 }}>
                  <Star size={14} fill={active.starred ? '#ffb900' : 'none'} />
                </button>
                {active.tags.map(t => (
                  <span key={t} style={{ background: '#ecfdf3', color: '#15803d', padding: '2px 8px', borderRadius: 10, fontSize: 11 }}>
                    #{t} <span onClick={() => removeTag(t)} style={{ cursor: 'pointer', marginLeft: 4 }}>×</span>
                  </span>
                ))}
                <button onClick={addTag} style={{ background: 'none', border: '1px dashed #ccc', borderRadius: 10, padding: '2px 8px', cursor: 'pointer', fontSize: 11, color: '#888' }}>
                  + 标签
                </button>
                <div style={{ flex: 1 }} />
                {active.trashed ? (
                  <>
                    <button onClick={() => restoreNote(active.id)} style={{ background: 'none', border: '1px solid #ddd', borderRadius: 3, padding: '3px 10px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                      <RotateCcw size={11} /> 还原
                    </button>
                    <button onClick={() => purgeNote(active.id)} style={{ background: '#d13438', color: 'white', border: 'none', borderRadius: 3, padding: '3px 10px', cursor: 'pointer', fontSize: 11 }}>
                      永久删除
                    </button>
                  </>
                ) : (
                  <button onClick={() => trashNote(active.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                    <Trash2 size={12} /> 删除
                  </button>
                )}
              </div>
            </div>

            {/* Toolbar */}
            <div style={{ padding: '6px 18px', borderBottom: '1px solid #e6ebf0', borderTop: '1px solid #e6ebf0', display: 'flex', gap: 2, background: '#f8fafc' }}>
              <TbBtn onClick={() => exec('formatBlock', '<h1>')} icon={<Heading1 size={14} />} title="标题1" />
              <TbBtn onClick={() => exec('formatBlock', '<h2>')} icon={<Heading2 size={14} />} title="标题2" />
              <TbBtn onClick={() => exec('formatBlock', '<h3>')} icon={<Heading3 size={14} />} title="标题3" />
              <Sep />
              <TbBtn onClick={() => exec('bold')} icon={<Bold size={14} />} title="加粗" />
              <TbBtn onClick={() => exec('italic')} icon={<Italic size={14} />} title="斜体" />
              <TbBtn onClick={() => exec('underline')} icon={<Underline size={14} />} title="下划线" />
              <select defaultValue="3" title="字号" onPointerDown={saveEditorSelection} onChange={(e) => exec('fontSize', e.target.value)}
                style={{ height: 27, border: '1px solid #e2e8f0', borderRadius: 5, background: 'white', color: '#334155', fontSize: 12, padding: '0 6px', cursor: 'pointer' }}>
                {FONT_SIZE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <Sep />
              <TbBtn onClick={() => exec('insertUnorderedList')} icon={<ListIcon size={14} />} title="无序列表" />
              <TbBtn onClick={() => exec('insertOrderedList')} icon={<ListOrdered size={14} />} title="有序列表" />
              <Sep />
              <TbBtn onClick={insertImage} icon={<ImageIcon size={14} />} title="插入图片" />
              <TbBtn onClick={insertLink} icon={<Link2 size={14} />} title="插入链接" />
            </div>

            {/* Content */}
            <div
              ref={editorRef}
              contentEditable={!active.trashed}
              suppressContentEditableWarning
              onInput={(e) => updateEditorContent(e.currentTarget.innerHTML)}
              onMouseUp={saveEditorSelection}
              onKeyUp={saveEditorSelection}
              onFocus={saveEditorSelection}
              onBlur={(e) => updateEditorContent(e.currentTarget.innerHTML)}
              style={{
                flex: 1, padding: '24px 32px', overflowY: 'auto', outline: 'none',
                fontSize: 15, lineHeight: 1.75, color: '#263238', background: '#fff',
              }}
            />

            <div style={{ padding: '6px 24px', borderTop: '1px solid #e6ebf0', fontSize: 10, color: '#94a3b8', display: 'flex', gap: 12, background: '#fbfdff' }}>
              <span>创建：{fmt(active.createdAt)}</span>
              <span>修改：{fmt(active.modifiedAt)}</span>
              <span>{saveState === 'failed' ? '保存失败' : saveState === 'saving' ? '保存中...' : '已保存'}</span>
              <div style={{ flex: 1 }} />
              <span>{stripHtml(active.content).length} 字</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

const Cat: React.FC<{ icon: React.ReactNode; label: string; active: boolean; onClick: () => void; count?: number }> = ({ icon, label, active, onClick, count }) => {
  const [hover, setHover] = useState(false);
  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        display: 'flex', alignItems: 'center', gap: 8, padding: '6px 16px', cursor: 'pointer',
        background: active ? 'rgba(34,197,94,0.18)' : (hover ? 'rgba(255,255,255,0.08)' : 'transparent'),
        borderLeft: active ? '3px solid #22c55e' : '3px solid transparent',
        color: active ? '#9ef3c0' : (hover ? '#ffffff' : '#d5dee7'),
        fontSize: 12,
        transition: 'background 0.12s ease, color 0.12s ease',
      }}>
      {icon}
      <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      {count !== undefined && count > 0 && <span style={{ fontSize: 10, color: active ? '#bbf7d0' : (hover ? '#ffffff' : '#94a3b8') }}>{count}</span>}
    </div>
  );
};

const SectionTitle: React.FC<{ label: string; action?: React.ReactNode }> = ({ label, action }) => (
  <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px 4px', fontSize: 10, fontWeight: 700, color: '#93a4b5', textTransform: 'uppercase' }}>
    <span style={{ flex: 1 }}>{label}</span>{action}
  </div>
);

const TbBtn: React.FC<{ icon: React.ReactNode; title: string; onClick: () => void }> = ({ icon, title, onClick }) => (
  <button title={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
    style={{ background: 'white', border: '1px solid #e2e8f0', padding: '4px 6px', cursor: 'pointer', color: '#334155', borderRadius: 5, boxShadow: '0 1px 2px rgba(15,23,42,0.04)' }}>
    {icon}
  </button>
);

const Sep: React.FC = () => <div style={{ width: 1, background: '#ddd', margin: '4px 4px' }} />;
