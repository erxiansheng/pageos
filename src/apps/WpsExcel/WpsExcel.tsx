import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';
import { modal } from '@/components/Modal/Modal';
import { useSystemStore } from '@/store/system.store';
import { Save, FilePlus, Plus, Minus, Calculator } from 'lucide-react';

const DEFAULT_ROWS = 30;
const DEFAULT_COLS = 12;
const COL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface SheetData {
  rows: number;
  cols: number;
  cells: Record<string, string>; // "A1" -> raw text (formula or literal)
}

function colName(i: number): string {
  if (i < 26) return COL_LETTERS[i];
  const a = Math.floor(i / 26) - 1;
  const b = i % 26;
  return COL_LETTERS[a] + COL_LETTERS[b];
}

function cellRef(row: number, col: number): string {
  return `${colName(col)}${row + 1}`;
}

function parseRef(ref: string): { row: number; col: number } | null {
  const m = ref.match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: parseInt(m[2], 10) - 1, col: col - 1 };
}

/** Evaluate a cell. Resolves formulas like =SUM(A1:A5), =A1+B2*3, plain numbers, or text. */
function evaluateCell(raw: string, cells: Record<string, string>, visiting: Set<string>): string {
  if (raw === undefined || raw === null || raw === '') return '';
  if (!raw.startsWith('=')) return raw;
  try {
    let expr = raw.slice(1).trim();
    // Expand ranges A1:A5 -> A1,A2,A3,A4,A5
    expr = expr.replace(/([A-Z]+\d+):([A-Z]+\d+)/g, (_m, a, b) => {
      const pa = parseRef(a); const pb = parseRef(b);
      if (!pa || !pb) return '0';
      const refs: string[] = [];
      for (let r = Math.min(pa.row, pb.row); r <= Math.max(pa.row, pb.row); r++) {
        for (let c = Math.min(pa.col, pb.col); c <= Math.max(pa.col, pb.col); c++) {
          refs.push(cellRef(r, c));
        }
      }
      return refs.join(',');
    });
    // Replace cell refs with their evaluated values
    expr = expr.replace(/[A-Z]+\d+/g, (ref) => {
      if (visiting.has(ref)) return '0'; // circular guard
      visiting.add(ref);
      const v = evaluateCell(cells[ref] ?? '', cells, visiting);
      visiting.delete(ref);
      const n = parseFloat(v);
      return isNaN(n) ? '0' : String(n);
    });
    // Implement basic functions: SUM, AVG/AVERAGE, MIN, MAX, COUNT
    expr = expr.replace(/\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([^()]*)\)/gi, (_m, fn, args) => {
      const nums = args.split(',').map((s: string) => parseFloat(s.trim())).filter((n: number) => !isNaN(n));
      if (nums.length === 0) return '0';
      const upper = fn.toUpperCase();
      if (upper === 'SUM') return String(nums.reduce((a: number, b: number) => a + b, 0));
      if (upper === 'AVG' || upper === 'AVERAGE') return String(nums.reduce((a: number, b: number) => a + b, 0) / nums.length);
      if (upper === 'MIN') return String(Math.min(...nums));
      if (upper === 'MAX') return String(Math.max(...nums));
      if (upper === 'COUNT') return String(nums.length);
      return '0';
    });
    // Reject any unsafe characters before `Function`-eval
    if (!/^[\d+\-*/().\s,eE]+$/.test(expr)) return '#ERR';
    // eslint-disable-next-line no-new-func
    const v = Function('"use strict";return (' + expr + ')')();
    return typeof v === 'number' && !isNaN(v) ? String(Math.round(v * 1e10) / 1e10) : String(v);
  } catch {
    return '#ERR';
  }
}

export const WpsExcel: React.FC<AppProps> = ({ initialFile }) => {
  const initial: SheetData = useMemo(() => {
    if (initialFile?.content) {
      try {
        const parsed = JSON.parse(initialFile.content);
        if (parsed && typeof parsed === 'object' && parsed.cells) {
          return { rows: parsed.rows ?? DEFAULT_ROWS, cols: parsed.cols ?? DEFAULT_COLS, cells: parsed.cells };
        }
      } catch { /* fallthrough */ }
    }
    return { rows: DEFAULT_ROWS, cols: DEFAULT_COLS, cells: {} };
  }, [initialFile]);

  const [data, setData] = useState<SheetData>(initial);
  const [active, setActive] = useState<string>('A1');
  const [editingValue, setEditingValue] = useState<string>('');
  const [fileMeta, setFileMeta] = useState<{ uuid: string; name: string } | null>(
    initialFile ? { uuid: initialFile.uuid, name: initialFile.name } : null,
  );
  const [modified, setModified] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const addNotification = useSystemStore((s) => s.addNotification);

  useEffect(() => { setEditingValue(data.cells[active] ?? ''); }, [active, data.cells]);

  const setCellRaw = useCallback((ref: string, raw: string) => {
    setData((d) => {
      const cells = { ...d.cells };
      if (raw === '') delete cells[ref]; else cells[ref] = raw;
      return { ...d, cells };
    });
    setModified(true);
  }, []);

  const save = async () => {
    const payload = JSON.stringify(data);
    if (!fileMeta) {
      const name = await modal.prompt('保存为：', '新建表格.wpsxls', { title: '保存表格' });
      if (!name) return;
      const meta = await fsApi.create('/Documents', name, 'file', 'application/x-pageos-excel');
      if (!meta) { addNotification({ title: '保存失败', body: '无法创建文件', type: 'error' }); return; }
      const ok = await fsApi.write(meta.uuid, payload);
      if (ok) { setFileMeta({ uuid: meta.uuid, name: meta.name }); setModified(false); addNotification({ title: '已保存', body: meta.name, type: 'success' }); }
    } else {
      const ok = await fsApi.write(fileMeta.uuid, payload);
      if (ok) { setModified(false); addNotification({ title: '已保存', body: fileMeta.name, type: 'success' }); }
      else addNotification({ title: '保存失败', type: 'error' });
    }
  };

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, fileMeta]);

  const newSheet = () => { setData({ rows: DEFAULT_ROWS, cols: DEFAULT_COLS, cells: {} }); setActive('A1'); setFileMeta(null); setModified(false); };

  const moveActive = (dr: number, dc: number) => {
    const p = parseRef(active); if (!p) return;
    const nr = Math.max(0, Math.min(data.rows - 1, p.row + dr));
    const nc = Math.max(0, Math.min(data.cols - 1, p.col + dc));
    setActive(cellRef(nr, nc));
  };

  const handleCellKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') { setCellRaw(active, editingValue); moveActive(1, 0); }
    else if (e.key === 'Tab') { e.preventDefault(); setCellRaw(active, editingValue); moveActive(0, e.shiftKey ? -1 : 1); }
    else if (e.key === 'Escape') { setEditingValue(data.cells[active] ?? ''); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f3f3f3', fontFamily: "'Segoe UI', system-ui" }}>
      {/* Toolbar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', background: 'white', borderBottom: '1px solid #e5e5e5' }}>
        <button className="app-toolbar-btn" onClick={newSheet} title="新建"><FilePlus size={14} /></button>
        <button className="app-toolbar-btn" onClick={save} title="保存 (Ctrl+S)"><Save size={14} /></button>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={() => setData((d) => ({ ...d, rows: d.rows + 5 }))} title="添加 5 行"><Plus size={12} /> 行</button>
        <button className="app-toolbar-btn" onClick={() => setData((d) => ({ ...d, rows: Math.max(5, d.rows - 5) }))} title="删除 5 行"><Minus size={12} /> 行</button>
        <button className="app-toolbar-btn" onClick={() => setData((d) => ({ ...d, cols: d.cols + 2 }))} title="添加 2 列"><Plus size={12} /> 列</button>
        <button className="app-toolbar-btn" onClick={() => setData((d) => ({ ...d, cols: Math.max(2, d.cols - 2) }))} title="删除 2 列"><Minus size={12} /> 列</button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: '#666' }}>{fileMeta?.name ?? '未命名表格'}{modified ? ' •' : ''}</span>
      </div>

      {/* Formula bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: '#fafafa', borderBottom: '1px solid #e5e5e5' }}>
        <span style={{ fontWeight: 600, fontSize: 13, width: 50, textAlign: 'center', background: 'white', border: '1px solid #ddd', borderRadius: 3, padding: '2px 4px' }}>{active}</span>
        <Calculator size={14} color="#666" />
        <input ref={inputRef} value={editingValue} onChange={(e) => setEditingValue(e.target.value)}
          onKeyDown={handleCellKey} onBlur={() => setCellRaw(active, editingValue)}
          placeholder="输入值或公式（如 =SUM(A1:A5)）"
          style={{ flex: 1, padding: '4px 8px', border: '1px solid #ddd', borderRadius: 3, fontSize: 13, fontFamily: 'Consolas, monospace' }} />
      </div>

      {/* Grid */}
      <div style={{ flex: 1, overflow: 'auto', background: 'white' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr>
              <th style={hStyle}></th>
              {Array.from({ length: data.cols }).map((_, c) => (
                <th key={c} style={hStyle}>{colName(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: data.rows }).map((_, r) => (
              <tr key={r}>
                <th style={hStyle}>{r + 1}</th>
                {Array.from({ length: data.cols }).map((_, c) => {
                  const ref = cellRef(r, c);
                  const raw = data.cells[ref] ?? '';
                  const display = evaluateCell(raw, data.cells, new Set([ref]));
                  const isActive = active === ref;
                  return (
                    <td key={c} onClick={() => setActive(ref)} onDoubleClick={() => { setActive(ref); setTimeout(() => inputRef.current?.focus(), 0); }}
                      style={{
                        border: '1px solid #e5e5e5',
                        background: isActive ? 'rgba(0,120,212,0.08)' : 'white',
                        outline: isActive ? '2px solid #0078d4' : undefined,
                        minWidth: 96, height: 24, padding: '0 6px',
                        cursor: 'cell',
                        textAlign: /^-?\d/.test(display) ? 'right' : 'left',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>
                      {display}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const hStyle: React.CSSProperties = {
  background: '#f5f5f5', border: '1px solid #d0d0d0', padding: '2px 8px',
  fontSize: 11, fontWeight: 600, color: '#555', position: 'sticky', top: 0,
  minWidth: 32,
};
