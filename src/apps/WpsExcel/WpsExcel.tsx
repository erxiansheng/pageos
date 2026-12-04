import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import type { AppProps } from '@/types/app.types';
import { fsApi } from '@/api/fs.api';
import { modal } from '@/components/Modal/Modal';
import { ContextMenu } from '@/components/ContextMenu/ContextMenu';
import { useContextMenu } from '@/hooks/useContextMenu';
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
  cutRefs?: string[];
  sheetId: string;
  cells?: CellClipboardCell[];
  width?: number;
  height?: number;
  range?: string;
}

interface CellClipboardCell {
  rowOffset: number;
  colOffset: number;
  raw: string;
  style?: CellStyle;
  ref: string;
}

interface SelectionRange {
  anchor: string;
  focus: string;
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

function boundsForRefs(refs: string[]): { top: number; left: number; bottom: number; right: number } | null {
  const parsed = refs.map(parseRef).filter((item): item is { row: number; col: number } => Boolean(item));
  if (parsed.length === 0) return null;
  return {
    top: Math.min(...parsed.map((item) => item.row)),
    left: Math.min(...parsed.map((item) => item.col)),
    bottom: Math.max(...parsed.map((item) => item.row)),
    right: Math.max(...parsed.map((item) => item.col)),
  };
}

function boundsForSelection(selection: SelectionRange): { top: number; left: number; bottom: number; right: number } | null {
  return boundsForRefs([selection.anchor, selection.focus]);
}

function refsInSelection(sheet: SheetData, selection: SelectionRange): string[] {
  const bounds = boundsForSelection(selection);
  if (!bounds) return [selection.focus];
  const refs: string[] = [];
  for (let row = Math.max(0, bounds.top); row <= Math.min(sheet.rows - 1, bounds.bottom); row++) {
    for (let col = Math.max(0, bounds.left); col <= Math.min(sheet.cols - 1, bounds.right); col++) refs.push(cellRef(row, col));
  }
  return refs;
}

function selectionLabel(refs: string[]): string {
  const bounds = boundsForRefs(refs);
  if (!bounds) return refs[0] ?? 'A1';
  const start = cellRef(bounds.top, bounds.left);
  const end = cellRef(bounds.bottom, bounds.right);
  return start === end ? start : `${start}:${end}`;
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
  return /\.wpsxls$/i.test(name) ? 'application/x-dasbos-excel' : XLSX_MIME;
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
  const [selection, setSelection] = useState<SelectionRange>({ anchor: 'A1', focus: 'A1' });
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
  const selectionDragRef = useRef<{ anchor: string; didDrag: boolean } | null>(null);
  const addNotification = useSystemStore((state) => state.addNotification);
  const { menu, open: openMenu, close: closeMenu } = useContextMenu();

  const sheet = useMemo(() => workbook.sheets.find((item) => item.id === workbook.activeSheetId) ?? workbook.sheets[0], [workbook]);
  const selectedRefs = useMemo(() => sheet ? refsInSelection(sheet, selection) : [active], [active, selection, sheet]);
  const selectedSet = useMemo(() => new Set(selectedRefs), [selectedRefs]);
  const activeStyle = sheet?.styles[active] ?? {};

  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadWorkbookFromFile(initialFile?.content, initialFile?.name, initialFile?.mimeType)
      .then((next) => {
        if (!alive) return;
        setWorkbook(next);
        setActive('A1');
        setSelection({ anchor: 'A1', focus: 'A1' });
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

  const applyStyleToRefs = useCallback((refs: string[], patch: CellStyle) => {
    updateActiveSheet((current) => {
      const styles = { ...current.styles };
      refs.forEach((ref) => {
        const merged = { ...(styles[ref] ?? {}), ...patch };
        Object.entries(merged).forEach(([key, value]) => {
          if (value === undefined || value === false || value === '') delete (merged as Record<string, unknown>)[key];
        });
        if (Object.keys(merged).length === 0) delete styles[ref];
        else styles[ref] = merged;
      });
      return { ...current, styles };
    });
  }, [updateActiveSheet]);

  const clearCells = useCallback((refs: string[]) => {
    updateActiveSheet((current) => {
      const cells = { ...current.cells };
      refs.forEach((ref) => { delete cells[ref]; });
      return { ...current, cells };
    });
    if (refs.includes(active)) setEditingValue('');
  }, [active, updateActiveSheet]);

  const clearFormats = useCallback((refs: string[]) => {
    updateActiveSheet((current) => {
      const styles = { ...current.styles };
      refs.forEach((ref) => { delete styles[ref]; });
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

  const applyActiveStyle = useCallback((patch: CellStyle) => applyStyleToRefs(selectedRefs, patch), [applyStyleToRefs, selectedRefs]);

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
    setSelection({ anchor: 'A1', focus: 'A1' });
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
    setSelection({ anchor: 'A1', focus: 'A1' });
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
    setSelection({ anchor: 'A1', focus: 'A1' });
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
      setSelection({ anchor: 'A1', focus: 'A1' });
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

  const moveActive = (rowDelta: number, colDelta: number, extend = false) => {
    const parsed = parseRef(active);
    if (!parsed || !sheet) return;
    const nextRow = Math.max(0, Math.min(sheet.rows - 1, parsed.row + rowDelta));
    const nextCol = Math.max(0, Math.min(sheet.cols - 1, parsed.col + colDelta));
    const nextRef = cellRef(nextRow, nextCol);
    setActive(nextRef);
    setSelection((current) => extend ? { anchor: current.anchor, focus: nextRef } : { anchor: nextRef, focus: nextRef });
    setEditingCell(null);
  };

  const beginEdit = (ref: string, seed?: string) => {
    const raw = sheet?.cells[ref] ?? '';
    setActive(ref);
    setSelection({ anchor: ref, focus: ref });
    setEditingValue(seed ?? raw);
    setEditingCell(ref);
  };

  const commitEdit = (move?: { row: number; col: number }) => {
    const target = editingCell ?? active;
    setCellRaw(target, editingValue);
    setEditingCell(null);
    setActive(target);
    if (move) moveActive(move.row, move.col);
  };

  const commitPendingEdit = () => {
    if (!editingCell) return;
    setCellRaw(editingCell, editingValue);
    setEditingCell(null);
  };

  const copyCells = async (refs: string[], cut = false) => {
    const targets = refs.length ? refs : [active];
    const bounds = boundsForRefs(targets);
    if (!bounds) return;
    const cells: CellClipboardCell[] = targets.map((ref) => {
      const parsed = parseRef(ref)!;
      return {
        rowOffset: parsed.row - bounds.top,
        colOffset: parsed.col - bounds.left,
        raw: sheet.cells[ref] ?? '',
        style: sheet.styles[ref],
        ref,
      };
    });
    const targetSet = new Set(targets);
    const matrix: string[][] = [];
    for (let row = bounds.top; row <= bounds.bottom; row++) {
      const line: string[] = [];
      for (let col = bounds.left; col <= bounds.right; col++) {
        const ref = cellRef(row, col);
        line.push(targetSet.has(ref) ? sheet.cells[ref] ?? '' : '');
      }
      matrix.push(line);
    }
    const raw = matrix.map((line) => line.join('\t')).join('\n');
    const single = targets.length === 1 ? targets[0] : undefined;
    setCellClipboard({
      raw,
      style: single ? sheet.styles[single] : undefined,
      cutFrom: cut && single ? single : undefined,
      cutRefs: cut ? targets : undefined,
      sheetId: sheet.id,
      cells,
      width: bounds.right - bounds.left + 1,
      height: bounds.bottom - bounds.top + 1,
      range: selectionLabel(targets),
    });
    try { await navigator.clipboard?.writeText(raw); } catch { /* ignore */ }
    addNotification({ title: cut ? '已剪切单元格' : '已复制单元格', body: selectionLabel(targets), type: 'info', duration: 1400 });
  };

  const copyActiveCell = async (cut = false) => {
    await copyCells(selectedRefs, cut);
  };

  const pasteToActive = async (targetRef = active) => {
    const target = parseRef(targetRef);
    if (!target) return;
    if (cellClipboard?.cells?.length) {
      const targetRefs: string[] = [];
      updateActiveSheet((current) => {
        const cells = { ...current.cells };
        const styles = { ...current.styles };
        cellClipboard.cells?.forEach((source) => {
          const nextRow = target.row + source.rowOffset;
          const nextCol = target.col + source.colOffset;
          if (nextRow >= current.rows || nextCol >= current.cols) return;
          const nextRef = cellRef(nextRow, nextCol);
          targetRefs.push(nextRef);
          if (source.raw === '') delete cells[nextRef];
          else cells[nextRef] = source.raw;
          if (source.style) styles[nextRef] = { ...source.style };
          else delete styles[nextRef];
        });
        if (cellClipboard.cutRefs && cellClipboard.sheetId === current.id) {
          const targetSet = new Set(targetRefs);
          cellClipboard.cutRefs.forEach((ref) => {
            if (!targetSet.has(ref)) {
              delete cells[ref];
              delete styles[ref];
            }
          });
        }
        return { ...current, cells, styles };
      });
      if (cellClipboard.cutRefs) setCellClipboard(null);
      const endRow = target.row + (cellClipboard.height ?? 1) - 1;
      const endCol = target.col + (cellClipboard.width ?? 1) - 1;
      setActive(targetRef);
      setSelection({ anchor: targetRef, focus: cellRef(Math.min(sheet.rows - 1, endRow), Math.min(sheet.cols - 1, endCol)) });
      setEditingValue(sheet.cells[targetRef] ?? '');
      addNotification({ title: '已粘贴', body: targetRef, type: 'success', duration: 1200 });
      return;
    }

    let raw = cellClipboard?.raw;
    try {
      const text = await navigator.clipboard?.readText();
      if (text !== undefined && text !== '') raw = text;
    } catch { /* ignore */ }
    if (raw === undefined) return;
    const rows = raw.replace(/\r\n/g, '\n').split('\n');
    if (rows.length > 1 || raw.includes('\t')) {
      updateActiveSheet((current) => {
        const cells = { ...current.cells };
        rows.forEach((line, rowOffset) => {
          line.split('\t').forEach((value, colOffset) => {
            const nextRow = target.row + rowOffset;
            const nextCol = target.col + colOffset;
            if (nextRow >= current.rows || nextCol >= current.cols) return;
            const ref = cellRef(nextRow, nextCol);
            if (value === '') delete cells[ref];
            else cells[ref] = value;
          });
        });
        return { ...current, cells };
      });
      setActive(targetRef);
      setSelection({ anchor: targetRef, focus: cellRef(Math.min(sheet.rows - 1, target.row + rows.length - 1), Math.min(sheet.cols - 1, target.col + Math.max(...rows.map((row) => row.split('\t').length)) - 1)) });
      addNotification({ title: '已粘贴', body: targetRef, type: 'success', duration: 1200 });
      return;
    }

    setActive(targetRef);
    setSelection({ anchor: targetRef, focus: targetRef });
    setCellRaw(targetRef, raw);
    setEditingValue(raw);
    if (cellClipboard) replaceCellStyle(targetRef, cellClipboard.style);
    if (cellClipboard?.cutFrom && cellClipboard.sheetId === sheet.id && cellClipboard.cutFrom !== targetRef) {
      setCellRaw(cellClipboard.cutFrom, '');
      replaceCellStyle(cellClipboard.cutFrom);
      setCellClipboard(null);
    }
    addNotification({ title: '已粘贴', body: targetRef, type: 'success', duration: 1200 });
  };

  const handleCellKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); commitEdit({ row: 1, col: 0 }); }
    else if (event.key === 'Tab') { event.preventDefault(); commitEdit({ row: 0, col: event.shiftKey ? -1 : 1 }); }
    else if (event.key === 'Escape') { setEditingValue(sheet?.cells[active] ?? ''); setEditingCell(null); }
  };

  const beginSelection = (ref: string) => {
    commitPendingEdit();
    selectionDragRef.current = { anchor: ref, didDrag: false };
    setActive(ref);
    setSelection({ anchor: ref, focus: ref });
    setEditingValue(sheet.cells[ref] ?? '');
  };

  const extendSelection = (ref: string) => {
    const drag = selectionDragRef.current;
    if (!drag) return;
    if (drag.anchor !== ref) drag.didDrag = true;
    setActive(ref);
    setSelection({ anchor: drag.anchor, focus: ref });
  };

  const finishSelection = (ref: string) => {
    const drag = selectionDragRef.current;
    selectionDragRef.current = null;
    setActive(ref);
    setEditingCell(null);
    setEditingValue(sheet.cells[ref] ?? '');
    if (!drag || !drag.didDrag) setSelection({ anchor: ref, focus: ref });
  };

  const openCellMenu = (event: React.MouseEvent, ref: string) => {
    const refs = selectedSet.has(ref) ? selectedRefs : [ref];
    if (!selectedSet.has(ref)) {
      commitPendingEdit();
      setActive(ref);
      setSelection({ anchor: ref, focus: ref });
      setEditingCell(null);
    }
    const style = sheet.styles[ref] ?? {};
    openMenu(event, [
      { label: '复制', icon: <Copy size={12} />, onClick: () => copyCells(refs, false) },
      { label: '剪切', icon: <Scissors size={12} />, onClick: () => copyCells(refs, true) },
      { label: '粘贴', icon: <ClipboardPaste size={12} />, onClick: () => pasteToActive(ref) },
      { divider: true },
      { label: '清除内容', icon: '⌫', onClick: () => clearCells(refs) },
      { label: '清除格式', icon: '◇', onClick: () => clearFormats(refs) },
      { divider: true },
      { label: '加粗', icon: <Bold size={12} />, onClick: () => applyStyleToRefs(refs, { bold: !style.bold }) },
      { label: '左对齐', icon: <AlignLeft size={12} />, onClick: () => applyStyleToRefs(refs, { align: 'left' }) },
      { label: '居中', icon: <AlignCenter size={12} />, onClick: () => applyStyleToRefs(refs, { align: 'center' }) },
      { label: '右对齐', icon: <AlignRight size={12} />, onClick: () => applyStyleToRefs(refs, { align: 'right' }) },
    ]);
  };

  const handleGridKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') { event.preventDefault(); copyActiveCell(false); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x') { event.preventDefault(); copyActiveCell(true); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteToActive(); return; }
    if (editingCell) return;
    if (event.key === 'Enter') { event.preventDefault(); beginEdit(active); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); clearCells(selectedRefs); return; }
    if (event.key === 'ArrowUp') { event.preventDefault(); moveActive(-1, 0, event.shiftKey); return; }
    if (event.key === 'ArrowDown') { event.preventDefault(); moveActive(1, 0, event.shiftKey); return; }
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveActive(0, -1, event.shiftKey); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); moveActive(0, 1, event.shiftKey); return; }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      beginEdit(active, event.key);
    }
  };

  if (!sheet) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: 'var(--win-surface)', color: 'var(--win-text)', fontFamily: "'Segoe UI', system-ui" }}>
      <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleImportFile} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 10px', background: 'var(--win-control-bg)', borderBottom: '1px solid var(--win-surface-stroke)', flexWrap: 'wrap' }}>
        <button className="app-toolbar-btn" onClick={createWorkbook} title="新建"><FilePlus size={14} /></button>
        <button className="app-toolbar-btn" onClick={save} title="保存为 xlsx / wpsxls (Ctrl+S)"><Save size={14} /></button>
        <button className="app-toolbar-btn" onClick={() => fileInputRef.current?.click()} title="导入 xlsx / xls / csv"><Upload size={14} /></button>
        <button className="app-toolbar-btn" onClick={exportXlsx} title="导出 xlsx"><Download size={14} /></button>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, rows: current.rows + 5 }))} title="添加 5 行"><Plus size={12} /> 行</button>
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, rows: Math.max(5, current.rows - 5) }))} title="删除 5 行"><Minus size={12} /> 行</button>
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, cols: current.cols + 2 }))} title="添加 2 列"><Plus size={12} /> 列</button>
        <button className="app-toolbar-btn" onClick={() => updateActiveSheet((current) => ({ ...current, cols: Math.max(2, current.cols - 2) }))} title="删除 2 列"><Minus size={12} /> 列</button>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={() => copyActiveCell(false)} title="复制单元格 (Ctrl+C)"><Copy size={12} /></button>
        <button className="app-toolbar-btn" onClick={() => copyActiveCell(true)} title="剪切单元格 (Ctrl+X)"><Scissors size={12} /></button>
        <button className="app-toolbar-btn" onClick={() => pasteToActive()} title="粘贴到当前单元格 (Ctrl+V)"><ClipboardPaste size={12} /></button>
        <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--win-surface-stroke)', margin: '0 4px' }} />
        <button className="app-toolbar-btn" onClick={addSheet} title="新建工作表"><Plus size={12} /> 工作表</button>
        <button className="app-toolbar-btn" onClick={removeSheet} disabled={workbook.sheets.length <= 1} title="删除当前工作表"><Trash2 size={12} /></button>
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--win-text-secondary)' }}>{loading ? '载入中...' : fileMeta?.name ?? '未命名表格'}{modified ? ' •' : ''}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px', background: 'var(--win-control-bg)', borderBottom: '1px solid var(--win-surface-stroke)', flexWrap: 'wrap' }}>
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

      <div style={{ display: 'flex', gap: 2, padding: '5px 8px 0', background: 'var(--win-control-bg)', borderBottom: '1px solid var(--win-surface-stroke)', overflowX: 'auto' }}>
        {workbook.sheets.map((item) => (
          <button
            key={item.id}
            onClick={() => { setWorkbook((current) => ({ ...current, activeSheetId: item.id })); setActive('A1'); setSelection({ anchor: 'A1', focus: 'A1' }); }}
            style={{
              border: '1px solid #d0d0d0',
              borderBottom: item.id === workbook.activeSheetId ? '1px solid white' : '1px solid #d0d0d0',
              background: item.id === workbook.activeSheetId ? 'var(--win-control-bg)' : 'var(--win-surface-2)',
              padding: '4px 12px', borderRadius: '4px 4px 0 0', cursor: 'pointer', fontSize: 12, color: 'var(--win-text)', flexShrink: 0,
            }}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', background: 'var(--win-control-bg)', borderBottom: '1px solid var(--win-surface-stroke)' }}>
        <span style={{ fontWeight: 600, fontSize: 13, width: 58, textAlign: 'center', background: 'var(--win-control-bg)', border: '1px solid var(--win-surface-stroke)', borderRadius: 3, padding: '2px 4px' }}>{active}</span>
        <Calculator size={14} color="#666" />
        <input ref={inputRef} value={editingValue} onChange={(event) => setEditingValue(event.target.value)}
          onKeyDown={handleCellKey} onBlur={() => {
            const target = editingCell ?? active;
            setCellRaw(target, editingValue);
            setEditingCell(null);
          }}
          placeholder="输入值或公式（如 =SUM(A1:A5)）"
          style={{ flex: 1, padding: '4px 8px', border: '1px solid #ddd', borderRadius: 3, fontSize: 13, fontFamily: 'Consolas, monospace' }} />
      </div>

      <div tabIndex={0} onKeyDown={handleGridKey} onMouseUp={() => { selectionDragRef.current = null; }} onMouseLeave={() => { selectionDragRef.current = null; }} style={{ flex: 1, overflow: 'auto', background: 'white', color: '#222', colorScheme: 'light', outline: 'none' }}>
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
                  const isSelected = selectedSet.has(ref);
                  const style = sheet.styles[ref] ?? {};
                  const textAlign = style.align ?? (/^-?\d/.test(display) ? 'right' : 'left');
                  const isEditing = editingCell === ref;
                  return (
                    <td key={col}
                      onMouseDown={(event) => { if (event.button === 0) { event.preventDefault(); beginSelection(ref); } }}
                      onMouseEnter={() => extendSelection(ref)}
                      onMouseUp={(event) => { if (event.button === 0) finishSelection(ref); }}
                      onDoubleClick={() => { commitPendingEdit(); beginEdit(ref); setTimeout(() => cellInputRef.current?.select(), 0); }}
                      onContextMenu={(event) => openCellMenu(event, ref)}
                      style={{
                        border: '1px solid #e5e5e5', background: style.backgroundColor ?? (isSelected ? 'rgba(0,120,212,0.08)' : 'white'),
                        outline: isActive ? '2px solid #0078d4' : undefined,
                        boxShadow: isSelected && !isActive ? 'inset 0 0 0 2px rgba(0,120,212,0.22)' : undefined,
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
                          onMouseDown={(event) => event.stopPropagation()}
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
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} />}
    </div>
  );
};

const hStyle: React.CSSProperties = {
  background: '#f5f5f5', border: '1px solid #d0d0d0', padding: '2px 8px',
  fontSize: 11, fontWeight: 600, color: '#555', position: 'sticky', top: 0,
  minWidth: 32,
};