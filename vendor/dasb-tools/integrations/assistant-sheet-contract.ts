export type CellEdit = { cell: string; value: string; kind: 'text' | 'number' | 'formula' };
export type CellResult = { cell: string; value: string; formula: string; type?: number; number?: number };

const safeFunctions = new Set(['SUM', 'AVERAGE', 'COUNT', 'COUNTA', 'MIN', 'MAX', 'ROUND', 'ABS', 'IF', 'SUMIF', 'COUNTIF', 'AND', 'OR', 'NOT', 'PRODUCT']);

export function cellPosition(address: string) {
  const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(address);
  if (!match) throw new Error('无效单元格地址：' + address.slice(0, 20));
  let col = 0;
  for (const char of match[1]) col = col * 26 + char.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (col > 16384 || row > 1048576) throw new Error('单元格地址超出工作表范围');
  return [row - 1, col - 1] as const;
}

export function normalizeFormula(value: string) {
  return value.replace(/^=/, '').replace(/"(?:""|[^"])*"|[^"]+/g, fragment =>
    fragment.startsWith('"') ? fragment : fragment.replace(/\s/g, '').toUpperCase());
}

function safeFormula(value: string) {
  const withoutText = value.replace(/"(?:""|[^"])*"/g, '0');
  return value.startsWith('=') && /^=[0-9A-Z.$:,+\-*/^%&=<> ()]+$/i.test(withoutText) &&
    [...withoutText.matchAll(/\b([A-Z][A-Z0-9_.]*)\s*\(/gi)].every(([, name]) => safeFunctions.has(name.toUpperCase()));
}

export function validateCells(raw: unknown): CellEdit[] {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 80) throw new Error('一次可写入 1–80 个单元格');
  const seen = new Set<string>();
  const cells: CellEdit[] = raw.map(item => {
    if (!item || typeof item.cell !== 'string' || typeof item.value !== 'string' ||
      !['text', 'number', 'formula'].includes(item.kind)) throw new Error('单元格格式无效');
    const cell = item.cell.trim().toUpperCase(), value = item.value;
    cellPosition(cell);
    if (seen.has(cell)) throw new Error('单元格重复：' + cell);
    seen.add(cell);
    if (!value.trim() || value.length > 500 || /[\r\n\t]/.test(value)) throw new Error('单元格内容为空、过长或包含换行：' + cell);
    if (item.kind === 'number' && (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(Number(value)))) {
      throw new Error('数字格式无效：' + cell);
    }
    if (item.kind === 'formula' && !safeFormula(value)) throw new Error('公式不在支持范围：' + cell);
    return { cell, value, kind: item.kind };
  });
  const formulas = new Map(cells.filter(edit => edit.kind === 'formula').map(edit => [edit.cell, edit.value]));
  const done = new Set<string>();
  const checking = new Set<string>();
  function visit(cell: string) {
    if (checking.has(cell)) throw new Error('公式存在循环引用：' + cell);
    if (done.has(cell)) return;
    checking.add(cell);
    const formula = formulas.get(cell)!.replace(/"(?:""|[^"])*"/g, ' ').replace(/\$/g, '');
    for (const [, first, last] of formula.toUpperCase().matchAll(/\b([A-Z]{1,3}[1-9]\d*)(?:\s*:\s*([A-Z]{1,3}[1-9]\d*))?\b/g)) {
      const [r1, c1] = cellPosition(first), [r2, c2] = cellPosition(last ?? first);
      for (const other of formulas.keys()) {
        const [r, c] = cellPosition(other);
        if (r >= Math.min(r1, r2) && r <= Math.max(r1, r2) && c >= Math.min(c1, c2) && c <= Math.max(c1, c2)) visit(other);
      }
    }
    checking.delete(cell);
    done.add(cell);
  }
  for (const cell of formulas.keys()) visit(cell);
  return cells;
}
