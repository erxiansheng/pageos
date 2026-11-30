import { createUniver, LocaleType, mergeLocales } from "@univerjs/presets";
import { UniverSheetsCorePreset } from "@univerjs/preset-sheets-core";
import zhCN from "@univerjs/preset-sheets-core/locales/zh-CN";
import "@univerjs/preset-sheets-core/lib/index.css";
import ExcelJS from "exceljs";
import { project, readProject, nameWith, type Mount } from "./shared";
import { download } from "../store";
export const mount: Mount = async (ctx) => {
  const container = document.createElement("div");
  container.className = "univer-stage";
  ctx.host.append(container);
  const { univer, univerAPI } = createUniver({
    locale: LocaleType.ZH_CN,
    locales: { [LocaleType.ZH_CN]: mergeLocales(zhCN) },
    presets: [UniverSheetsCorePreset({ container })],
  });
  let workbook: any;
  const blank = () => ({
    id: crypto.randomUUID(),
    name: "工作簿",
    appVersion: "0.1",
    locale: "zhCN",
    sheetOrder: ["sheet1"],
    sheets: {
      sheet1: {
        id: "sheet1",
        name: "工作表1",
        rowCount: 1000,
        columnCount: 26,
        cellData: {},
      },
    },
  });
  const load = (data: any) => {
    if (workbook) univerAPI.disposeUnit(workbook.getId());
    workbook = univerAPI.createWorkbook(data);
  };
  load(ctx.content ? JSON.parse(ctx.content) : blank());
  const subscription = univerAPI.addEvent(
    univerAPI.Event.CommandExecuted,
    (event: any) => {
      if (
        event.type === 2 ||
        /mutation/.test(event.id || event.commandId || "")
      )
        ctx.changed();
    },
  );
  return {
    serialize: () => JSON.stringify(workbook.save()),
    shortcuts:
      "方向键移动；Enter/Tab 确认并移动；F2 编辑；Ctrl/Cmd+C/X/V 复制剪切粘贴；Ctrl/Cmd+Z/Y 撤销重做。其余工作表、选择与公式快捷键使用 Univer 社区引擎原生绑定。",
    importFile: async (file) => {
      if (/\.dasb$/i.test(file.name)) {
        load(JSON.parse(await readProject(file, "sheet")));
        ctx.changed();
        return;
      }
      const book = new ExcelJS.Workbook();
      if (/\.csv$/i.test(file.name)) {
        throw new Error("请先将 CSV 转为 XLSX；当前此引擎入口接入 XLSX。");
      }
      await book.xlsx.load(await file.arrayBuffer());
      const model: any = {
        ...blank(),
        name: file.name,
        sheets: {},
        sheetOrder: [],
        styles: {},
      };
      book.worksheets.forEach((sheet, index) => {
        const id = `sheet${index + 1}`;
        model.sheetOrder.push(id);
        const s: any = {
          id,
          name: sheet.name,
          rowCount: Math.max(sheet.rowCount + 100, 1000),
          columnCount: Math.max(sheet.columnCount + 10, 26),
          cellData: {},
          rowData: {},
          columnData: {},
          mergeData: [],
        };
        model.sheets[id] = s;
        sheet.eachRow((row, r) => {
          if (row.height) s.rowData[r - 1] = { h: (row.height * 4) / 3 };
          row.eachCell((cell, c) => {
            let v: any = cell.value;
            const entry: any = {};
            if (v && typeof v === "object" && "formula" in v) {
              entry.f = "=" + v.formula;
              entry.v = v.result ?? "";
            } else if (v instanceof Date) {
              entry.v = v.getTime() / 86400000 + 25569;
              entry.t = 2;
            } else if (v && typeof v === "object" && "richText" in v)
              entry.v = v.richText.map((x: any) => x.text).join("");
            else if (v && typeof v === "object" && "text" in v)
              entry.v = v.text;
            else entry.v = v ?? "";
            const styleId = `s${index}_${r}_${c}`;
            const color = cell.font?.color?.argb;
            const fill = (cell.fill as any)?.fgColor?.argb;
            model.styles[styleId] = {
              bl: cell.font?.bold ? 1 : 0,
              it: cell.font?.italic ? 1 : 0,
              fs: cell.font?.size || 11,
              ff: cell.font?.name || "Arial",
              cl: color ? { rgb: "#" + color.slice(-6) } : undefined,
              bg: fill ? { rgb: "#" + fill.slice(-6) } : undefined,
            };
            entry.s = styleId;
            if (!s.cellData[r - 1]) s.cellData[r - 1] = {};
            s.cellData[r - 1][c - 1] = entry;
          });
        });
        sheet.columns.forEach((col, i) => {
          if (col.width) s.columnData[i] = { w: col.width * 7 };
        });
        for (const merge of sheet.model.merges || []) {
          const [a, b] = merge.split(":");
          const ac = sheet.getCell(a),
            bc = sheet.getCell(b);
          s.mergeData.push({
            startRow: Number(ac.row) - 1,
            endRow: Number(bc.row) - 1,
            startColumn: Number(ac.col) - 1,
            endColumn: Number(bc.col) - 1,
          });
        }
      });
      if (!model.sheetOrder.length) throw new Error("工作簿没有工作表");
      load(model);
      ctx.changed();
      ctx.notice(
        "已导入可编辑表格；图表、宏、透视表、复杂条件格式及外部链接尚未完整映射。原件已保留。",
      );
    },
    exportFile: async (name, format = "xlsx") => {
      const model: any = workbook.save();
      if (format === "project")
        return project(JSON.stringify(model), name, "sheet");
      const book = new ExcelJS.Workbook();
      for (const id of model.sheetOrder) {
        const s = model.sheets[id];
        const ws = book.addWorksheet(s.name);
        for (const [r, row] of Object.entries<any>(s.cellData || {})) {
          for (const [c, cell] of Object.entries<any>(row || {})) {
            if (!cell) continue;
            const dest = ws.getCell(Number(r) + 1, Number(c) + 1);
            dest.value = cell.f
              ? { formula: cell.f.replace(/^=/, ""), result: cell.v }
              : (cell.v ?? "");
            const style =
              typeof cell.s === "string" ? model.styles?.[cell.s] : cell.s;
            if (style) {
              dest.font = {
                name: style.ff,
                size: style.fs,
                bold: !!style.bl,
                italic: !!style.it,
                color: style.cl?.rgb
                  ? { argb: "FF" + style.cl.rgb.replace("#", "") }
                  : undefined,
              };
              if (style.bg?.rgb)
                dest.fill = {
                  type: "pattern",
                  pattern: "solid",
                  fgColor: { argb: "FF" + style.bg.rgb.replace("#", "") },
                };
            }
          }
        }
        for (const [r, data] of Object.entries<any>(s.rowData || {}))
          if (data.h) ws.getRow(Number(r) + 1).height = (data.h * 3) / 4;
        for (const [c, data] of Object.entries<any>(s.columnData || {}))
          if (data.w) ws.getColumn(Number(c) + 1).width = data.w / 7;
        for (const m of s.mergeData || [])
          ws.mergeCells(
            m.startRow + 1,
            m.startColumn + 1,
            m.endRow + 1,
            m.endColumn + 1,
          );
      }
      book.calcProperties.fullCalcOnLoad = true;
      download(
        (await book.xlsx.writeBuffer()) as BlobPart,
        nameWith(name, "xlsx"),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
    },
    dispose: () => {
      subscription.dispose();
      univer.dispose();
    },
  };
};
