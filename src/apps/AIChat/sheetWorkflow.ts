import { appTool } from '@/lib/assistantAppTools';
import { fsApi } from '@/api/fs.api';
import { fsBus } from '@/lib/fsBus';
import { blobToDataUrl, contentToArrayBuffer } from '@/lib/officeFiles';
import type { useOpenApp } from '@/hooks/useOpenApp';
import { normalizeFormula, validateCells, type CellEdit, type CellResult } from '../../../vendor/dasb-tools/integrations/assistant-sheet-contract';

export type SheetAction = { type: 'sheet'; name: string; cells: CellEdit[] };
export type StepReporter = (label: string, state: 'running' | 'done' | 'error', detail?: string) => void;

export const sheetSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    rows: { type: 'array', maxItems: 16, items: { type: 'array', maxItems: 12, items: { type: 'string' } } },
  },
  required: ['name', 'rows'], additionalProperties: false,
};

export const sheetPrompt = [
  'Convert the task into a single Excel sheet starting at A1. Return only JSON {"name":"工作表","rows":[["列标题1","列标题2"],["用户原文","=B1"]]}',
  'Each inner array is one row, columns in order. Use separate strings for cells. Formulas begin with = and use Excel cell addresses.',
  'Write headers and exactly the rows needed. Preserve each name and number from the user verbatim. Do not repeat rows or copy example data.',
  '每件商品只占一条数据行。只在用户明确要求汇总全表时才加汇总行。每行总价引用本行数量和单价单元格。最多 16 行，每行 12 列。'
].join('\n');

export function wantsSheet(text: string) {
  return /(?:表格|工作簿|工作表|单元格|xlsx|excel)/i.test(text) &&
    /(?:写入|填入|填写|录入|写上|填上|填充|新建|创建|生成|制作|公式|计算|列出|插入)/u.test(text);
}

export function inlineSheet(text: string): SheetAction | undefined {
  const start = /^(?:请)?(?:打开|新建|创建|生成)(?:一个)?(?:Excel\s*)?表格[，；：:]\s*/i.exec(text);
  if (!start) return;
  const clauses = text.slice(start[0].length).replace(/。$/, '').split(/[；;，\n]/).map(part => part.trim()).filter(Boolean);
  const name = clauses.find(part => /^(?:文件名|保存为)/.test(part))?.replace(/^(?:文件名(?:叫|为|是)?|保存为)\s*/, '') ?? '助手工作表';
  const cells = [];
  for (const part of clauses) {
    if (/^(?:文件名|保存为)/.test(part)) continue;
    const match = /^([A-Z]{1,3}[1-9]\d*)\s*(?:填入|写入|填|写|[:：=])\s*(.+)$/i.exec(part);
    if (!match) return;
    const [, cell, raw] = match;
    const value = raw.trim();
    const quoted = /^[「“"'].+[」”"']$/u.test(value);
    const kind = !quoted && value.startsWith('=') ? 'formula' :
      !quoted && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? 'number' : 'text';
    cells.push({ cell, value: quoted ? value.slice(1, -1) : value, kind });
  }
  if (!cells.length) return;
  return toSheet(name, cells);
}

function toSheet(name: unknown, cells: unknown): SheetAction {
  const title = typeof name === 'string' ? name.replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 70) : '';
  return { type: 'sheet', name: (title.replace(/\.xlsx$/i, '') || '助手工作表') + '.xlsx', cells: validateCells(cells) };
}

export function parseSheet(answer: string): SheetAction {
  let raw: unknown;
  try { raw = JSON.parse(answer.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, '')); }
  catch { throw new Error('模型未返回完整表格计划。可以缩短要求，或直接指定单元格地址。'); }
  if (!raw || typeof raw !== 'object' || !('rows' in raw) || !Array.isArray(raw.rows) || raw.rows.length > 16) {
    throw new Error('模型未返回可执行的表格计划');
  }
  const rows: string[][] = raw.rows.map(row => {
    if (!Array.isArray(row) || row.length > 12 || row.some(value => typeof value !== 'string')) throw new Error('表格行格式无效');
    return row;
  });
  // Small models may emit the same complete table repeatedly until the token limit.
  // Keep identical data rows unless the header and the entire table repeat.
  const rowKeys = rows.map(row => JSON.stringify(row));
  const repeatedHeader = rowKeys.findIndex((key, index) => index >= 2 && key === rowKeys[0]);
  const uniqueRows = repeatedHeader >= 2 && rows.length >= repeatedHeader * 2 &&
    new Set(rows[0].filter(Boolean)).size >= 2 &&
    rowKeys.slice(repeatedHeader).every((key, index) => key === rowKeys[index % repeatedHeader])
    ? rows.slice(0, repeatedHeader) : rows;
  const cells = uniqueRows.flatMap((row, index) => {
    return row.flatMap((value, col) => {
      if (!value.trim()) return [];
      const kind = value.startsWith('=') ? 'formula' :
        /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? 'number' : 'text';
      return [{ cell: String.fromCharCode(65 + col) + (index + 1), value, kind }];
    });
  });
  return toSheet('name' in raw ? raw.name : undefined, cells);
}

export async function runSheet(action: SheetAction, openApp: ReturnType<typeof useOpenApp>, signal: AbortSignal, report: StepReporter) {
  async function step<T>(label: string, run: () => Promise<T>, detail: (result: T) => string) {
    signal.throwIfAborted();
    report(label, 'running');
    try {
      const result = await run();
      signal.throwIfAborted();
      report(label, 'done', detail(result));
      return result;
    } catch (error) {
      report(label, 'error', error instanceof Error ? error.message : '操作失败');
      throw error;
    }
  }
  const cells = validateCells(action.cells);
  const windowId = await step('打开 Office 表格', async () => {
    const id = openApp('wps-excel', { assistantFreshSheet: true });
    if (!id) throw new Error('无法打开 Office 表格');
    await appTool(id, 'sheet.prepare', cells, signal);
    return id;
  }, () => '编辑器已就绪');
  await step('写入数据和公式', async () => {
    const result = await appTool(windowId, 'sheet.write', cells, signal) as { written: number };
    if (result.written !== cells.length) throw new Error('编辑器未确认全部单元格写入');
    return result;
  }, result => result.written + ' 个单元格');
  const readback = await step('读回并校验', async () => {
    const result = await appTool(windowId, 'sheet.read', cells, signal) as { cells: CellResult[] };
    for (const edit of cells) {
      const actual = result.cells.find(cell => cell.cell === edit.cell);
      const matches = actual && (edit.kind === 'formula' ? normalizeFormula(actual.formula) === normalizeFormula(edit.value) && actual.type !== 3 :
        !actual.formula && (edit.kind === 'number' ? actual.type === 0 && Number(actual.value) === Number(edit.value) : actual.value === edit.value));
      if (!matches) throw new Error(edit.cell + ' 读回的内容、公式或计算结果未通过校验');
    }
    return result.cells;
  }, values => values.some(cell => cell.formula) ?
    values.filter(cell => cell.formula).slice(0, 8).map(cell => cell.cell + ' = ' + cell.value).join('，') : '所有单元格一致');
  return step('保存并检查 XLSX', async () => {
    const { file } = await appTool(windowId, 'sheet.save', cells, signal) as { file: File };
    if (!(file instanceof File) || !file.size) throw new Error('编辑器未返回有效工作簿');
    const { read } = await import('xlsx');
    const content = await blobToDataUrl(file);
    const verifyFile = (buffer: ArrayBuffer) => {
      const book = read(buffer, { type: 'array', cellFormula: true });
      const worksheet = book.Sheets[book.SheetNames[0]];
      for (const edit of cells) {
        const cell = worksheet?.[edit.cell];
        const actual = readback.find(result => result.cell === edit.cell);
        if (!cell || (edit.kind === 'formula' ? cell.t === 'e' || !cell.f || normalizeFormula(cell.f) !== normalizeFormula(edit.value) ||
          (actual?.type === 0 && cell.v !== actual.number) :
          cell.f || (edit.kind === 'number' ? cell.t !== 'n' || cell.v !== Number(edit.value) : cell.v !== edit.value))) {
          throw new Error('XLSX 中 ' + edit.cell + ' 与编辑器数据不一致');
        }
      }
    };
    verifyFile(await file.arrayBuffer());
    signal.throwIfAborted();
    const saved = await fsApi.upload('/Documents', action.name, content, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (!saved) throw new Error('写入本机文档目录失败');
    fsBus.emit('/Documents');
    const persisted = await fsApi.read(saved.uuid);
    if (!persisted) throw new Error('无法读回已保存的文件');
    verifyFile(await contentToArrayBuffer(persisted));
    await appTool(windowId, 'sheet.bind', saved.uuid, signal);
    return saved.name;
  }, name => '文档 / ' + name);
}
