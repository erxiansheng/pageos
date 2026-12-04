import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { AppProps } from '@/types/app.types';
import DOMPurify from 'dompurify';
import './sticky-notes.css';
import { modal } from '@/components/Modal/Modal';
import {
  Plus, Search, Trash2, Star, Bold, Italic, Underline, List as ListIcon,
  ListOrdered, Heading1, Heading2, Heading3, Image as ImageIcon, Link2,
  Folder, BookOpen, Tag as TagIcon, RotateCcw, ChevronLeft, X,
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

const STORAGE = 'dasbos:notes:v2';
const NB_STORAGE = 'dasbos:notes:notebooks';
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
  const [savedNotes, setSavedNotes] = useState<{ notes: Note[]; ok: boolean }>();
  const editorRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<Range | null>(null);

  useEffect(() => {
    const ok = saveNotes(notes);
    let current = true;
    queueMicrotask(() => { if (current) setSavedNotes({ notes, ok }); });
    return () => { current = false; };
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
  const loadedNote = useRef<string | null>(null);

  // Keep editor content synced when switching notes (without dispatching cursor jumps mid-typing)
  useEffect(() => {
    const id = active?.id ?? null;
    if (loadedNote.current === id) return;
    loadedNote.current = id;
    selectionRef.current = null;
    if (active && editorRef.current) editorRef.current.innerHTML = DOMPurify.sanitize(active.content);
  }, [active]);

  const createNote = () => {
    const nb = filter.type === 'notebook' ? filter.name : (notebooks[0] ?? '默认笔记本');
    const note: Note = {
      id: crypto.randomUUID(), title: '无标题笔记', content: '',
      notebook: nb, tags: [], starred: false, trashed: false,
      createdAt: Date.now(), modifiedAt: Date.now(),
    };
    setNotes(n => [note, ...n]);
    if (filter.type !== 'all' && filter.type !== 'notebook') setFilter({ type: 'all' });
    setSearch('');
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
    <div className="notes">
      <div className="notes-layout" data-has-note={Boolean(active)}>
        <nav className="notes-nav" aria-label="笔记分类">
          <Cat icon={<BookOpen size={16} />} label="全部笔记" active={filter.type === 'all'} onClick={() => setFilter({ type: 'all' })} count={notes.filter(n => !n.trashed).length} />
          <Cat icon={<Star size={16} />} label="星标" active={filter.type === 'starred'} onClick={() => setFilter({ type: 'starred' })} count={notes.filter(n => !n.trashed && n.starred).length} />
          <Cat icon={<Trash2 size={16} />} label="回收站" active={filter.type === 'trash'} onClick={() => setFilter({ type: 'trash' })} count={notes.filter(n => n.trashed).length} />
          <SectionTitle label="笔记本" action={<button onClick={addNotebook} title="新建笔记本" aria-label="新建笔记本"><Plus size={15} /></button>} />
          {notebooks.map(nb => (
            <Cat key={nb} icon={<Folder size={15} />} label={nb} active={filter.type === 'notebook' && filter.name === nb}
              onClick={() => setFilter({ type: 'notebook', name: nb })} count={notes.filter(n => !n.trashed && n.notebook === nb).length} />
          ))}
          {allTags.length > 0 && <SectionTitle label="标签" />}
          {allTags.map(t => (
            <Cat key={t} icon={<TagIcon size={14} />} label={t} active={filter.type === 'tag' && filter.name === t}
              onClick={() => setFilter({ type: 'tag', name: t })} count={notes.filter(n => !n.trashed && n.tags.includes(t)).length} />
          ))}
        </nav>

        <section className="notes-index" aria-label="笔记列表">
          <div className="notes-searchbar">
            <label className="notes-search">
              <Search size={15} />
              <input aria-label="搜索笔记" value={search} onChange={e => setSearch(e.target.value)} placeholder="搜索笔记" />
            </label>
            <button type="button" className="notes-new" onClick={createNote} title="新建笔记" aria-label="新建笔记"><Plus size={18} /></button>
          </div>
          <div className="notes-index-meta">
            <span>共 {filtered.length} 条</span>
            <select aria-label="笔记排序" value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}>
              <option value="modified">按修改时间</option>
              <option value="created">按创建时间</option>
              <option value="title">按标题</option>
            </select>
          </div>
          <div className="notes-list">
            {filtered.length === 0 && <p className="notes-list-empty">{search ? '未找到匹配的笔记' : '这里没有笔记'}</p>}
            {filtered.map(n => (
              <button type="button" key={n.id} className="notes-card" aria-pressed={n.id === activeId} onClick={() => setActiveId(n.id)}>
                <strong>{n.starred && <Star className="notes-star" size={12} fill="currentColor" />}{n.title || '无标题'}</strong>
                <span className="notes-card-preview">{stripHtml(n.content).slice(0, 60) || '空白笔记'}</span>
                <span className="notes-card-date">{fmt(n.modifiedAt)} · {n.notebook}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="notes-editor" aria-label="笔记编辑区">
          {!active ? (
            <div className="notes-empty">
              <BookOpen size={36} strokeWidth={1.45} />
              <strong>选择一篇笔记</strong>
              <button type="button" onClick={createNote}>新建笔记</button>
            </div>
          ) : (
            <>
              <div className="notes-editor-head">
                <button className="notes-back" onClick={() => setActiveId(null)}><ChevronLeft size={16} /> 笔记列表</button>
                <input className="notes-title" aria-label="笔记标题" value={active.title} readOnly={active.trashed} onChange={e => updateActive({ title: e.target.value })} />
                <div className="notes-meta">
                  <select aria-label="移动到笔记本" disabled={active.trashed} value={active.notebook} onChange={e => updateActive({ notebook: e.target.value })}>
                    {notebooks.map(nb => <option key={nb} value={nb}>{nb}</option>)}
                  </select>
                  {!active.trashed && <>
                    <button type="button" aria-label="星标笔记" aria-pressed={active.starred} onClick={() => updateActive({ starred: !active.starred })}>
                      <Star className={active.starred ? 'notes-star' : undefined} size={15} fill={active.starred ? 'currentColor' : 'none'} />
                    </button>
                    {active.tags.map(t => (
                      <span key={t} className="notes-tag">#{t}<button aria-label={`移除标签 ${t}`} onClick={() => removeTag(t)}><X size={12} /></button></span>
                    ))}
                    <button type="button" onClick={addTag}>添加标签</button>
                  </>}
                  <div className="notes-meta-spacer" />
                  {active.trashed ? (
                    <>
                      <button type="button" onClick={() => restoreNote(active.id)}><RotateCcw size={13} />还原</button>
                      <button type="button" className="notes-delete" onClick={() => purgeNote(active.id)}>永久删除</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => trashNote(active.id)}><Trash2 size={15} />删除</button>
                  )}
                </div>
              </div>
              {!active.trashed && <div className="notes-format" role="group" aria-label="文本格式">
                <TbBtn onClick={() => exec('formatBlock', '<h1>')} icon={<Heading1 size={16} />} title="标题1" />
                <TbBtn onClick={() => exec('formatBlock', '<h2>')} icon={<Heading2 size={16} />} title="标题2" />
                <TbBtn onClick={() => exec('formatBlock', '<h3>')} icon={<Heading3 size={16} />} title="标题3" />
                <Sep />
                <TbBtn onClick={() => exec('bold')} icon={<Bold size={16} />} title="加粗" />
                <TbBtn onClick={() => exec('italic')} icon={<Italic size={16} />} title="斜体" />
                <TbBtn onClick={() => exec('underline')} icon={<Underline size={16} />} title="下划线" />
                <select defaultValue="3" aria-label="字号" onPointerDown={saveEditorSelection} onChange={e => exec('fontSize', e.target.value)}>
                  {FONT_SIZE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <Sep />
                <TbBtn onClick={() => exec('insertUnorderedList')} icon={<ListIcon size={16} />} title="无序列表" />
                <TbBtn onClick={() => exec('insertOrderedList')} icon={<ListOrdered size={16} />} title="有序列表" />
                <Sep />
                <TbBtn onClick={insertImage} icon={<ImageIcon size={16} />} title="插入图片" />
                <TbBtn onClick={insertLink} icon={<Link2 size={16} />} title="插入链接" />
              </div>}
              <div ref={editorRef} className="notes-content" contentEditable={!active.trashed}
                role="textbox" aria-label="笔记正文" aria-multiline="true" aria-readonly={active.trashed}
                suppressContentEditableWarning onInput={e => updateEditorContent(e.currentTarget.innerHTML)}
                onMouseUp={saveEditorSelection} onKeyUp={saveEditorSelection} onFocus={saveEditorSelection} />
              <footer className="notes-footer">
                <span>修改于 {fmt(active.modifiedAt)}</span>
                <span role="status">{savedNotes?.notes !== notes ? '保存中…' : savedNotes.ok ? '已保存到本机' : '保存失败'}</span>
                <span>{stripHtml(active.content).length} 字</span>
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  );
};

const Cat: React.FC<{ icon: React.ReactNode; label: string; active: boolean; onClick: () => void; count?: number }> = ({ icon, label, active, onClick, count }) => (
  <button type="button" className="notes-cat" aria-pressed={active} onClick={onClick}>
    {icon}<span>{label}</span>{Boolean(count) && <small>{count}</small>}
  </button>
);

const SectionTitle: React.FC<{ label: string; action?: React.ReactNode }> = ({ label, action }) => (
  <div className="notes-nav-heading"><span>{label}</span>{action}</div>
);

const TbBtn: React.FC<{ icon: React.ReactNode; title: string; onClick: () => void }> = ({ icon, title, onClick }) => (
  <button type="button" aria-label={title} title={title} onMouseDown={e => e.preventDefault()} onClick={onClick}>{icon}</button>
);

const Sep: React.FC = () => <span className="notes-format-divider" aria-hidden="true" />;
