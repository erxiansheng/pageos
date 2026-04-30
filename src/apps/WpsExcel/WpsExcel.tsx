import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';
import { modal } from '@/components/Modal/Modal';
import { useSystemStore } from '@/store/system.store';
import { fsBus } from '@/lib/fsBus';
import { XLSX_MIME, blobToDataUrl, contentToArrayBuffer, downloadBlob, ensureExtension, isDataUrl } from '@/lib/officeFiles';
import {
  Save, FilePlus, Plus, Minus, Calculator, Upload, Download, Trash2,
  Copy, ClipboardPaste, Scissors, Bold, Italic, Underline, AlignLeft,
  AlignCenter, AlignRight, Type, PaintBucket,
} from 'lucide-react';

const DEFAULT_ROWS = 30;
const DEFAULT_COLS = 12;
const COL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface SheetData {
  id: string;
  name: string;
  rows: number;
  cols: number;
  cells: Record<string, string>;
  styles: Record<string, CellStyle>;
}

interface WorkbookData {
  sheets: SheetData[];
  activeSheetId: string;
}

type CellAlign = 'left' | 'center' | 'right';

interface CellStyle {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: CellAlign;
}

interface CellClipboard {
  raw: string;
  style?: CellStyle;
  cutFrom?: string;
  sheetId: string;
}

const FONT_SIZES = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32];
const FONT_FAMILIES = ['Segoe UI', 'Arial', 'Calibri', 'Microsoft YaHei', 'SimSun', 'Consolas'];

function colName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const remainder = (n - 1) % 26;
    name = COL_LETTERS[remainder] + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function cellRef(row: number, col: number): string {
  return `${colName(col)}${row + 1}`;
}

function parseRef(ref: string): { row: number; col: number } | null {
  const match = ref.match(/^([A-Z]+)(\d+)$/);
  if (!match) return null;
  let col = 0;
  for (const char of match[1]) col = col * 26 + (char.charCodeAt(0) - 64);
  return { row: parseInt(match[2], 10) - 1, col: col - 1 };
}

function createSheet(name: string): SheetData {
  return { id: crypto.randomUUID(), name, rows: DEFAULT_ROWS, cols: DEFAULT_COLS, cells: {}, styles: {} };
}

function blankWorkbook(): WorkbookData {
  const sheet = createSheet('Sheet1');
  return { sheets: [sheet], activeSheetId: sheet.id };
}

function normaliseWorkbook(value: unknown): WorkbookData | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<WorkbookData> & Partial<SheetData>;
  if (Array.isArray(candidate.sheets) && candidate.sheets.length > 0) {
    const sheets = candidate.sheets.map((sheet, index) => ({
      id: sheet.id || crypto.randomUUID(),
      name: sheet.name || `Sheet${index + 1}`,
      rows: Math.max(1, sheet.rows || DEFAULT_ROWS),
      cols: Math.max(1, sheet.cols || DEFAULT_COLS),
      cells: sheet.cells || {},
      styles: sheet.styles || {},
    }));
    const activeSheetId = sheets.some((sheet) => sheet.id === candidate.activeSheetId)
      ? String(candidate.activeSheetId)
      : sheets[0].id;
    return { sheets, activeSheetId };
  }
  if (candidate.cells && typeof candidate.cells === 'object') {
    const sheet: SheetData = {
      id: crypto.randomUUID(),
      name: candidate.name || 'Sheet1',
      rows: Math.max(1, candidate.rows || DEFAULT_ROWS),
      cols: Math.max(1, candidate.cols || DEFAULT_COLS),
      cells: candidate.cells as Record<string, string>,
      styles: (candidate.styles as Record<string, CellStyle>) || {},
    };
    return { sheets: [sheet], activeSheetId: sheet.id };
  }
  return null;
}

function isSpreadsheetBinary(name?: string, mimeType?: string, content?: string): boolean {
  return /\.(xlsx|xls|csv)$/i.test(name ?? '') || mimeType === XLSX_MIME || (isDataUrl(content) && /spreadsheet|excel|csv/i.test(content.slice(0, 80)));
}

function mimeForName(name: string): string {
  return /\.wpsxls$/i.test(name) ? 'application/x-pageos-excel' : XLSX_MIME;
}

async function loadWorkbookFromFile(content: string | undefined, name?: string, mimeType?: string): Promise<WorkbookData> {
  if (!content) return blankWorkbook();
  if (isSpreadsheetBinary(name, mimeType, content)) {
    try {
      const buffer = await contentToArrayBuffer(content);
      return workbookFromArrayBuffer(buffer);
    } catch {
      return blankWorkbook();
    }
  }
  try {
    const parsed = JSON.parse(content);
    return normaliseWorkbook(parsed) ?? blankWorkbook();
  } catch {
    return blankWorkbook();
  }
}

function workbookFromArrayBuffer(buffer: ArrayBuffer): WorkbookData {
  const parsed = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheets: SheetData[] = parsed.SheetNames.map((name) => {
    const worksheet = parsed.Sheets[name];
    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
    const cells: Record<string, string> = {};
    for (let row = range.s.r; row <= range.e.r; row++) {
      for (let col = range.s.c; col <= range.e.c; col++) {
        const address = XLSX.utils.encode_cell({ r: row, c: col });
        const cell = worksheet[address];
        if (!cell) continue;
        const ref = cellRef(row, col);
        if (cell.f) cells[ref] = `=${cell.f}`;
        else if (cell.w !== undefined) cells[ref] = String(cell.w);
        else if (cell.v !== undefined) cells[ref] = String(cell.v);
      }
    }
    return {
      id: crypto.randomUUID(),
      name,
      rows: Math.max(DEFAULT_ROWS, range.e.r + 1),
      cols: Math.max(DEFAULT_COLS, range.e.c + 1),
      cells,
      styles: {},
    };
  });
  if (sheets.length === 0) sheets.push(createSheet('Sheet1'));
  return { sheets, activeSheetId: sheets[0].id };
}

function sheetToWorksheet(sheet: SheetData): XLSX.WorkSheet {
  const worksheet: XLSX.WorkSheet = {};
  Object.entries(sheet.cells).forEach(([ref, raw]) => {
    const parsed = parseRef(ref);
    if (!parsed || raw === '') return;
    const address = XLSX.utils.encode_cell({ r: parsed.row, c: parsed.col });
    if (raw.startsWith('=')) {
      worksheet[address] = { t: 'n', f: raw.slice(1), v: 0 };
    } else {
      const trimmed = raw.trim();
      const numeric = Number(trimmed);
      if (trimmed !== '' && !Number.isNaN(numeric) && /^[-+]?\d+(\.\d+)?$/.test(trimmed)) worksheet[address] = { t: 'n', v: numeric };
      else worksheet[address] = { t: 's', v: raw };
    }
    const style = sheet.styles[ref];
    if (style) (worksheet[address] as XLSX.CellObject & { s?: unknown }).s = toXlsxStyle(style);
  });
  Object.entries(sheet.styles).forEach(([ref, style]) => {
    if (sheet.cells[ref] !== undefined) return;
    const parsed = parseRef(ref);
    if (!parsed) return;
    const address = XLSX.utils.encode_cell({ r: parsed.row, c: parsed.col });
    worksheet[address] = { t: 's', v: '' };
    (worksheet[address] as XLSX.CellObject & { s?: unknown }).s = toXlsxStyle(style);
  });
  worksheet['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: sheet.rows - 1, c: sheet.cols - 1 } });
  return worksheet;
}

function normaliseHex(color?: string): string | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  return color.toUpperCase();
}

function toXlsxStyle(style: CellStyle) {
  const color = normaliseHex(style.color)?.slice(1);
  const fill = normaliseHex(style.backgroundColor)?.slice(1);
  return {
    font: {
      name: style.fontFamily,
      sz: style.fontSize,
      bold: style.bold,
      italic: style.italic,
      underline: style.underline,
      color: color ? { rgb: color } : undefined,
    },
    fill: fill ? { patternType: 'solid', fgColor: { rgb: fill } } : undefined,
    alignment: style.align ? { horizontal: style.align } : undefined,
  };
}

function safeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim() || 'Sheet';
  return cleaned.slice(0, 31);
}

function workbookToBlob(workbook: WorkbookData): Blob {
  const xlsx = XLSX.utils.book_new();
  workbook.sheets.forEach((sheet, index) => {
    XLSX.utils.book_append_sheet(xlsx, sheetToWorksheet(sheet), safeSheetName(sheet.name || `Sheet${index + 1}`));
  });
  const output = XLSX.write(xlsx, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([output], { type: XLSX_MIME });
}

async function workbookToContent(workbook: WorkbookData, name: string): Promise<string> {
  if (/\.wpsxls$/i.test(name)) return JSON.stringify(workbook);
  return blobToDataUrl(workbookToBlob(workbook));
}

function evaluateCell(raw: string, cells: Record<string, string>, visiting: Set<string>): string {
  if (raw === undefined || raw === null || raw === '') return '';
  if (!raw.startsWith('=')) return raw;
  try {
    let expr = raw.slice(1).trim();
    expr = expr.replace(/([A-Z]+\d+):([A-Z]+\d+)/g, (_match, a, b) => {
      const start = parseRef(a);
      const end = parseRef(b);
      if (!start || !end) return '0';
      const refs: string[] = [];
      for (let row = Math.min(start.row, end.row); row <= Math.max(start.row, end.row); row++) {
        for (let col = Math.min(start.col, end.col); col <= Math.max(start.col, end.col); col++) refs.push(cellRef(row, col));
      }
      return refs.join(',');
    });
    expr = expr.replace(/[A-Z]+\d+/g, (ref) => {
      if (visiting.has(ref)) return '0';
      visiting.add(ref);
      const value = evaluateCell(cells[ref] ?? '', cells, visiting);
      visiting.delete(ref);
      const numberValue = parseFloat(value);
      return Number.isNaN(numberValue) ? '0' : String(numberValue);
    });
    expr = expr.replace(/\b(SUM|AVG|AVERAGE|MIN|MAX|COUNT)\(([^()]*)\)/gi, (_match, fn, args) => {
      const nums = args.split(',').map((part: string) => parseFloat(part.trim())).filter((n: number) => !Number.isNaN(n));
      if (nums.length === 0) return '0';
      const upper = fn.toUpperCase();
      if (upper === 'SUM') return String(nums.reduce((a: number, b: number) => a + b, 0));
      if (upper === 'AVG' || upper === 'AVERAGE') return String(nums.reduce((a: number, b: number) => a + b, 0) / nums.length);
      if (upper === 'MIN') return String(Math.min(...nums));
      if (upper === 'MAX') return String(Math.max(...nums));
      if (upper === 'COUNT') return String(nums.length);
      return '0';
    });
    if (!/^[\d+\-*/().\s,eE]+$/.test(expr)) return '#ERR';
    const value = Function('"use strict";return (' + expr + ')')();
    return typeof value === 'number' && !Number.isNaN(value) ? String(Math.round(value * 1e10) / 1e10) : String(value);
  } catch {
    return '#ERR';
  }
}

export const WpsExcel: React.FC<AppProps> = ({ initialFile }) => {
  const [workbook, setWorkbook] = useState<WorkbookData>(() => blankWorkbook());
  const [active, setActive] = useState<string>('A1');
  const [editingValue, setEditingValue] = useState<string>('');
  const [editingCell, setEditingCell] = useState<string | null>(null);
  const [cellClipboard, setCellClipboard] = useState<CellClipboard | null>(null);
  const [fileMeta, setFileMeta] = useState<{ uuid: string; name: string; mimeType?: string } | null>(
    initialFile ? { uuid: initialFile.uuid, name: initialFile.name, mimeType: initialFile.mimeType } : null,
  );
  const [modified, setModified] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cellInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const addNotification = useSystemStore((state) => state.addNotification);

  const sheet = useMemo(() => workbook.sheets.find((item) => item.id === workbook.activeSheetId) ?? workbook.sheets[0], [workbook]);
  const activeStyle = sheet?.styles[active] ?? {};

  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadWorkbookFromFile(initialFile?.content, initialFile?.name, initialFile?.mimeType)
      .then((next) => {
        if (!alive) return;
        setWorkbook(next);
        setActive('A1');
        setEditingCell(null);
        setModified(false);
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [initialFile?.content, initialFile?.mimeType, initialFile?.name]);

  useEffect(() => { setEditingValue(sheet?.cells[active] ?? ''); }, [active, sheet?.cells]);

  useEffect(() => {
    if (!editingCell) return;
    const id = window.setTimeout(() => cellInputRef.current?.focus(), 0);
    return () => window.clearTimeout(id);
  }, [editingCell]);

  const updateActiveSheet = useCallback((updater: (current: SheetData) => SheetData) => {
    setWorkbook((current) => ({
      ...current,
      sheets: current.sheets.map((item) => item.id === current.activeSheetId ? updater(item) : item),
    }));
    setModified(true);
  }, []);

  const setCellRaw = useCallback((ref: string, raw: string) => {
    updateActiveSheet((current) => {
      const cells = { ...current.cells };
      if (raw === '') delete cells[ref];
      else cells[ref] = raw;
      return { ...current, cells };
    });
  }, [updateActiveSheet]);

  const setCellStyle = useCallback((ref: string, patch: CellStyle) => {
    updateActiveSheet((current) => {
      const styles = { ...current.styles };
      const merged = { ...(styles[ref] ?? {}), ...patch };
      Object.entries(merged).forEach(([key, value]) => {
        if (value === undefined || value === false || value === '') delete (merged as Record<string, unknown>)[key];
      });
      if (Object.keys(merged).length === 0) delete styles[ref];
      else styles[ref] = merged;
      return { ...current, styles };
    });
  }, [updateActiveSheet]);

  const replaceCellStyle = useCallback((ref: string, style?: CellStyle) => {
    updateActiveSheet((current) => {
      const styles = { ...current.styles };
      if (!style || Object.keys(style).length === 0) delete styles[ref];
      else styles[ref] = { ...style };
      return { ...current, styles };
    });
  }, [updateActiveSheet]);

  const applyActiveStyle = useCallback((patch: CellStyle) => setCellStyle(active, patch), [active, setCellStyle]);

  const save = useCallback(async () => {
    const promptedName = fileMeta?.name ?? await modal.prompt('保存为：', '新建表格.xlsx', { title: '保存表格' });
    const targetName = promptedName ? ensureExtension(promptedName, /\.wpsxls$/i.test(promptedName) ? '.wpsxls' : '.xlsx') : '';
    if (!targetName) return;
    const payload = await workbookToContent(workbook, targetName);
    if (!fileMeta) {
      const meta = await fsApi.create('/Documents', targetName, 'file', mimeForName(targetName));
      if (!meta) { addNotification({ title: '保存失败', body: '无法创建文件', type: 'error' }); return; }
      const ok = await fsApi.write(meta.uuid, payload);
      if (ok) {
        setFileMeta({ uuid: meta.uuid, name: meta.name, mimeType: meta.mimeType });
        setModified(false);
        fsBus.emit('/Documents');
        addNotification({ title: '已保存', body: meta.name, type: 'success' });
      }
      return;
    }
    const ok = await fsApi.write(fileMeta.uuid, payload);
    if (ok) {
      setModified(false);
      fsBus.emit('*');
      addNotification({ title: '已保存', body: fileMeta.name, type: 'success' });
    } else addNotification({ title: '保存失败', type: 'error' });
  }, [addNotification, fileMeta, workbook]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 's') { event.preventDefault(); save(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [save]);

  const createWorkbook = () => {
    const next = blankWorkbook();
    setWorkbook(next);
    setActive('A1');
    setEditingCell(null);
    setFileMeta(null);
    setModified(false);
  };

  const addSheet = async () => {
    const name = await modal.prompt('工作表名称：', `Sheet${workbook.sheets.length + 1}`, { title: '新建工作表' });
    if (!name) return;
    const next = createSheet(name.trim() || `Sheet${workbook.sheets.length + 1}`);
    setWorkbook((current) => ({ ...current, sheets: [...current.sheets, next], activeSheetId: next.id }));
    setActive('A1');
    setEditingCell(null);
    setModified(true);
  };

  const removeSheet = async () => {
    if (workbook.sheets.length <= 1) return;
    if (!(await modal.confirm(`删除工作表「${sheet.name}」？`, { title: '删除工作表', danger: true, okText: '删除' }))) return;
    setWorkbook((current) => {
      const sheets = current.sheets.filter((item) => item.id !== current.activeSheetId);
      return { sheets, activeSheetId: sheets[0].id };
    });
    setActive('A1');
    setEditingCell(null);
    setModified(true);
  };

  const handleImportFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const next = workbookFromArrayBuffer(await file.arrayBuffer());
      setWorkbook(next);
      setActive('A1');
      setEditingCell(null);
      setFileMeta(null);
      setModified(true);
      addNotification({ title: '导入完成', body: file.name, type: 'success' });
    } catch {
      addNotification({ title: '导入失败', body: '无法解析该表格文件', type: 'error' });
    }
  };

  const exportXlsx = () => {
    const baseName = fileMeta?.name.replace(/\.[^.]+$/, '') || '表格';
    downloadBlob(workbookToBlob(workbook), `${baseName}.xlsx`);
  };

  const moveActive = (rowDelta: number, colDelta: number) => {
    const parsed = parseRef(active);
    if (!parsed || !sheet) return;
    const nextRow = Math.max(0, Math.min(sheet.rows - 1, parsed.row + rowDelta));
    const nextCol = Math.max(0, Math.min(sheet.cols - 1, parsed.col + colDelta));
    setActive(cellRef(nextRow, nextCol));
  };

  const beginEdit = (ref: string, seed?: string) => {
    const raw = sheet?.cells[ref] ?? '';
    setActive(ref);
    setEditingValue(seed ?? raw);
    setEditingCell(ref);
  };

  const commitEdit = (move?: { row: number; col: number }) => {
    setCellRaw(active, editingValue);
    setEditingCell(null);
    if (move) moveActive(move.row, move.col);
  };

  const copyActiveCell = async (cut = false) => {
    const raw = sheet.cells[active] ?? '';
    const style = sheet.styles[active];
    setCellClipboard({ raw, style, cutFrom: cut ? active : undefined, sheetId: sheet.id });
    try { await navigator.clipboard?.writeText(raw); } catch { /* ignore */ }
    addNotification({ title: cut ? '已剪切单元格' : '已复制单元格', body: `${active} ${raw || '(空)'}`, type: 'info', duration: 1400 });
  };

  const pasteToActive = async () => {
    let raw = cellClipboard?.raw;
    try {
      const text = await navigator.clipboard?.readText();
      if (text !== undefined && text !== '') raw = text;
    } catch { /* ignore */ }
    if (raw === undefined) return;
    setCellRaw(active, raw);
    setEditingValue(raw);
    if (cellClipboard) replaceCellStyle(active, cellClipboard.style);
    if (cellClipboard?.cutFrom && cellClipboard.sheetId === sheet.id && cellClipboard.cutFrom !== active) {
      setCellRaw(cellClipboard.cutFrom, '');
      replaceCellStyle(cellClipboard.cutFrom);
      setCellClipboard(null);
    }
    addNotification({ title: '已粘贴', body: active, type: 'success', duration: 1200 });
  };

  const handleCellKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); commitEdit({ row: 1, col: 0 }); }
    else if (event.key === 'Tab') { event.preventDefault(); commitEdit({ row: 0, col: event.shiftKey ? -1 : 1 }); }
    else if (event.key === 'Escape') { setEditingValue(sheet?.cells[active] ?? ''); setEditingCell(null); }
  };

  const handleGridKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') { event.preventDefault(); copyActiveCell(false); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x') { event.preventDefault(); copyActiveCell(true); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteToActive(); return; }
    if (editingCell) return;
    if (event.key === 'Enter') { event.preventDefault(); beginEdit(active); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); setCellRaw(active, ''); setEditingValue(''); return; }
    if (event.key === 'ArrowUp') { event.preventDefault(); moveActive(-1, 0); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); moveActive(1, 0); return; }
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveActive(0, -1); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); moveActive(0, 1); return; }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      beginEdit(active, event.key);
    }
  };

  if (!sheet) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#f3f3f3', fontFamily: "'Segoe UI', system-ui" }}>
      <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleImportFile} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', background: 'white', borderBottom: '1px solid #e5e5e5', flexWrap: 'wrap' }}>
        <button className="app-toolbar-btn" onClick={createWorkbook} title="新建"><FilePlus size={14} /></button>
        <button className="app-toolbar-btn" onClick={save} title="保存为 xlsx / wpsxls (Ctrl+S)"><Save size={14} /></button>
        <button className="app-toolbar-btn" onClick={() => fileInputRef.current?.click()} title="导入 xlsx / xls / csv"><Upload size={14} /></button>
        <button className="app-toolbar-btn" onClick={exportXlsx} title="导出 xlsx"><Download size={14} /></button>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, rows: current.rows + 5 }))} title="添加 5 行"><Plus size={12} /> 行</button>
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, rows: Math.max(5, current.rows - 5) }))} title="删除 5 行"><Minus size={12} /> 行</button>
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, cols: current.cols + 2 }))} title="添加 2 列"><Plus size={12} /> 列</button>
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, cols: Math.max(2, current.cols - 2) }))} title="删除 2 列"><Minus size={12} /> 列</button>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={() => copyActiveCell(false)} title="复制单元格 (Ctrl+C)"><Copy size={12} /></button>
        <button className="app-toolbar-btn" onClick={() => copyActiveCell(true)} title="剪切单元格 (Ctrl+X)"><Scissors size={12} /></button>
        <button className="app-toolbar-btn" onClick={pasteToActive} title="粘贴到当前单元格 (Ctrl+V)"><ClipboardPaste size={12} /></button>
        <div style={{ width: 1, alignSelf: 'stretch', background: '#e5e5e5', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={addSheet} title="新建工作表"><Plus size={12} /> 工作表</button>
        <button className="app-toolbar-btn" onClick={removeSheet} disabled={workbook.sheets.length <= 1} title="删除当前工作表"><Trash2 size={12} /></button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: '#666' }}>{loading ? '载入中...' : fileMeta?.name ?? '未命名表格'}{modified ? ' •' : ''}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', background: '#fbfbfb', borderBottom: '1px solid #e5e5e5', flexWrap: 'wrap' }}>
        <Type size={14} color="#666" />
        <select value={activeStyle.fontFamily ?? 'Segoe UI'} onChange={(event) => applyActiveStyle({ fontFamily: event.target.value })}
          style={{ height: 26, border: '1px solid #ddd', borderRadius: 4, background: 'white', fontSize: 12 }}>
          {FONT_FAMILIES.map((font) => <option key={font} value={font}>{font}</option>)}
        </select>
        <select value={activeStyle.fontSize ?? 12} onChange={(event) => applyActiveStyle({ fontSize: Number(event.target.value) })}
          style={{ height: 26, border: '1px solid #ddd', borderRadius: 4, background: 'white', fontSize: 12 }}>
          {FONT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
        </select>
        <button className="app-toolbar-btn" onClick={() => applyActiveStyle({ bold: !activeStyle.bold })} title="加粗" style={{ background: activeStyle.bold ? 'rgba(0,120,212,0.16)' : undefined }}><Bold size={13} /></button>
        <button className="app-toolbar-btn" onClick={() => applyActiveStyle({ italic: !activeStyle.italic })} title="斜体" style={{ background: activeStyle.italic ? 'rgba(0,120,212,0.16)' : undefined }}><Italic size={13} /></button>
        <button className="app-toolbar-btn" onClick={() => applyActiveStyle({ underline: !activeStyle.underline })} title="下划线" style={{ background: activeStyle.underline ? 'rgba(0,120,212,0.16)' : undefined }}><Underline size={13} /></button>
        <label className="app-toolbar-btn" title="字体颜色" style={{ gap: 4 }}>
          <Type size={12} />
          <input type="color" value={activeStyle.color ?? '#1a1a1a'} onChange={(event) => applyActiveStyle({ color: event.target.value })} style={{ width: 22, height: 18, padding: 0, border: 'none', background: 'transparent' }} />
        </label>
        <label className="app-toolbar-btn" title="填充颜色" style={{ gap: 4 }}>
          <PaintBucket size={12} />
          <input type="color" value={activeStyle.backgroundColor ?? '#ffffff'} onChange={(event) => applyActiveStyle({ backgroundColor: event.target.value })} style={{ width: 22, height: 18, padding: 0, border: 'none', background: 'transparent' }} />
        </label>
        <button className="app-toolbar-btn" onClick={() => applyActiveStyle({ align: 'left' })} title="左对齐" style={{ background: activeStyle.align === 'left' ? 'rgba(0,120,212,0.16)' : undefined }}><AlignLeft size={13} /></button>
        <button className="app-toolbar-btn" onClick={() => applyActiveStyle({ align: 'center' })} title="居中" style={{ background: activeStyle.align === 'center' ? 'rgba(0,120,212,0.16)' : undefined }}><AlignCenter size={13} /></button>
        <button className="app-toolbar-btn" onClick={() => applyActiveStyle({ align: 'right' })} title="右对齐" style={{ background: activeStyle.align === 'right' ? 'rgba(0,120,212,0.16)' : undefined }}><AlignRight size={13} /></button>
      </div>

      <div style={{ display: 'flex', gap: 2, padding: '5px 8px 0', background: '#f7f7f7', borderBottom: '1px solid #e5e5e5', overflowX: 'auto' }}>
        {workbook.sheets.map((item) => (
          <button
            key={item.id}
            onClick={() => { setWorkbook((current) => ({ ...current, activeSheetId: item.id })); setActive('A1'); }}
            style={{
              border: '1px solid #d0d0d0',
              borderBottom: item.id === workbook.activeSheetId ? '1px solid white' : '1px solid #d0d0d0',
              background: item.id === workbook.activeSheetId ? 'white' : '#ededed',
              padding: '4px 12px', borderRadius: '4px 4px 0 0', cursor: 'pointer', fontSize: 12, color: '#333', flexShrink: 0,
            }}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: '#fafafa', borderBottom: '1px solid #e5e5e5' }}>
        <span style={{ fontWeight: 600, fontSize: 13, width: 58, textAlign: 'center', background: 'white', border: '1px solid #ddd', borderRadius: 3, padding: '2px 4px' }}>{active}</span>
        <Calculator size={14} color="#666" />
        <input ref={inputRef} value={editingValue} onChange={(event) => setEditingValue(event.target.value)}
          onKeyDown={handleCellKey} onBlur={() => { setCellRaw(active, editingValue); setEditingCell(null); }}
          placeholder="输入值或公式（如 =SUM(A1:A5)）"
          style={{ flex: 1, padding: '4px 8px', border: '1px solid #ddd', borderRadius: 3, fontSize: 13, fontFamily: 'Consolas, monospace' }} />
      </div>

      <div tabIndex={0} onKeyDown={handleGridKey} style={{ flex: 1, overflow: 'auto', background: 'white', outline: 'none' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr>
              <th style={hStyle}></th>
              {Array.from({ length: sheet.cols }).map((_, col) => <th key={col} style={hStyle}>{colName(col)}</th>)}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sheet.rows }).map((_, row) => (
              <tr key={row}>
                <th style={hStyle}>{row + 1}</th>
                {Array.from({ length: sheet.cols }).map((_, col) => {
                  const ref = cellRef(row, col);
                  const raw = sheet.cells[ref] ?? '';
                  const display = evaluateCell(raw, sheet.cells, new Set([ref]));
                  const isActive = active === ref;
                  const style = sheet.styles[ref] ?? {};
                  const textAlign = style.align ?? (/^-?\d/.test(display) ? 'right' : 'left');
                  const isEditing = editingCell === ref;
                  return (
                    <td key={col} onClick={() => beginEdit(ref)} onDoubleClick={() => { beginEdit(ref); setTimeout(() => cellInputRef.current?.select(), 0); }}
                      style={{
                        border: '1px solid #e5e5e5', background: style.backgroundColor ?? (isActive ? 'rgba(0,120,212,0.08)' : 'white'),
                        outline: isActive ? '2px solid #0078d4' : undefined,
                        minWidth: 96, height: 26, padding: isEditing ? 0 : '0 6px', cursor: 'cell',
                        textAlign, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                        color: style.color,
                        fontFamily: style.fontFamily,
                        fontSize: style.fontSize,
                        fontWeight: style.bold ? 700 : undefined,
                        fontStyle: style.italic ? 'italic' : undefined,
                        textDecoration: style.underline ? 'underline' : undefined,
                      }}>
                      {isEditing ? (
                        <input
                          ref={cellInputRef}
                          value={editingValue}
                          onChange={(event) => setEditingValue(event.target.value)}
                          onKeyDown={handleCellKey}
                          onBlur={() => commitEdit()}
                          style={{
                            width: '100%', height: '100%', border: 'none', outline: 'none', padding: '0 6px',
                            background: 'transparent', color: style.color ?? '#111', textAlign,
                            fontFamily: style.fontFamily, fontSize: style.fontSize ?? 12,
                            fontWeight: style.bold ? 700 : undefined,
                            fontStyle: style.italic ? 'italic' : undefined,
                            textDecoration: style.underline ? 'underline' : undefined,
                          }}
                        />
                      ) : display}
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