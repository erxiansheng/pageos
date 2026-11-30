import { init, type WrappedPdfiumModule } from "@embedpdf/pdfium";
import wasmURL from "@embedpdf/pdfium/pdfium.wasm?url";
let runtime: Promise<WrappedPdfiumModule> | undefined;
async function engine() {
  return (runtime ??= (async () => {
    const response = await fetch(wasmURL);
    if (!response.ok) throw new Error("PDF 编辑引擎加载失败");
    const pdf = await init({ wasmBinary: await response.arrayBuffer() });
    pdf.PDFiumExt_Init();
    return pdf;
  })().catch((error) => {
    runtime = undefined;
    throw error;
  }));
}
export interface OriginalText {
  index: number;
  text: string;
  bounds: number[];
  size: number;
  color: string;
  matrix: number[];
}
async function withPage<T>(
  bytes: Uint8Array,
  pageIndex: number,
  fn: (pdf: WrappedPdfiumModule, doc: number, page: number) => T,
) {
  const pdf = await engine(),
    memory = pdf.pdfium;
  const pointer = memory.wasmExports.malloc(bytes.length);
  (memory as unknown as { HEAPU8: Uint8Array }).HEAPU8.set(bytes, pointer);
  const doc = pdf.FPDF_LoadMemDocument(pointer, bytes.length, ""),
    page = doc ? pdf.FPDF_LoadPage(doc, pageIndex) : 0;
  try {
    if (!doc || !page) throw new Error("此 PDF 页面无法编辑");
    return fn(pdf, doc, page);
  } finally {
    if (page) pdf.FPDF_ClosePage(page);
    if (doc) pdf.FPDF_CloseDocument(doc);
    memory.wasmExports.free(pointer);
  }
}
export async function originalTexts(
  bytes: Uint8Array,
  pageIndex: number,
): Promise<OriginalText[]> {
  return withPage(bytes, pageIndex, (pdf, _doc, page) => {
    const memory = pdf.pdfium,
      scratch = memory.wasmExports.malloc(64),
      textPage = pdf.FPDFText_LoadPage(page),
      result: OriginalText[] = [];
    try {
      for (let index = 0; index < pdf.FPDFPage_CountObjects(page); index++) {
        const object = pdf.FPDFPage_GetObject(page, index);
        if (pdf.FPDFPageObj_GetType(object) !== 1) continue;
        const length = pdf.FPDFTextObj_GetText(object, textPage, 0, 0);
        if (length < 2) continue;
        const buffer = memory.wasmExports.malloc(length);
        let text = "";
        try {
          pdf.FPDFTextObj_GetText(object, textPage, buffer, length);
          text = memory.UTF16ToString(buffer);
        } finally {
          memory.wasmExports.free(buffer);
        }
        if (
          !text.trim() ||
          !pdf.FPDFPageObj_GetBounds(
            object,
            scratch,
            scratch + 4,
            scratch + 8,
            scratch + 12,
          )
        )
          continue;
        const bounds = [0, 4, 8, 12].map((offset) =>
          memory.getValue(scratch + offset, "float"),
        );
        pdf.FPDFTextObj_GetFontSize(object, scratch);
        const size = memory.getValue(scratch, "float");
        pdf.FPDFPageObj_GetMatrix(object, scratch);
        const matrix = [0, 4, 8, 12, 16, 20].map((offset) =>
          memory.getValue(scratch + offset, "float"),
        );
        pdf.FPDFPageObj_GetFillColor(
          object,
          scratch,
          scratch + 4,
          scratch + 8,
          scratch + 12,
        );
        const color =
          "#" +
          [0, 4, 8]
            .map((offset) =>
              memory
                .getValue(scratch + offset, "i32")
                .toString(16)
                .padStart(2, "0"),
            )
            .join("");
        result.push({ index, text, bounds, size, color, matrix });
      }
      return result;
    } finally {
      pdf.FPDFText_ClosePage(textPage);
      memory.wasmExports.free(scratch);
    }
  });
}
/** Remove the real text object and regenerate page content. No white covering rectangle. */
export async function removeOriginalText(
  bytes: Uint8Array,
  pageIndex: number,
  index: number,
) {
  return withPage(bytes, pageIndex, (pdf, doc, page) => {
    const object = pdf.FPDFPage_GetObject(page, index);
    if (
      !object ||
      pdf.FPDFPageObj_GetType(object) !== 1 ||
      !pdf.FPDFPage_RemoveObject(page, object)
    )
      throw new Error("原文字对象已改变，请重新选择");
    pdf.FPDFPageObj_Destroy(object);
    if (!pdf.FPDFPage_GenerateContent(page))
      throw new Error("PDF 内容更新失败");
    const writer = pdf.PDFiumExt_OpenFileWriter();
    let pointer = 0;
    try {
      if (!pdf.PDFiumExt_SaveAsCopy(doc, writer))
        throw new Error("PDF 保存失败");
      const length = pdf.PDFiumExt_GetFileWriterSize(writer);
      pointer = pdf.pdfium.wasmExports.malloc(length);
      pdf.PDFiumExt_GetFileWriterData(writer, pointer, length);
      return (pdf.pdfium as unknown as { HEAPU8: Uint8Array }).HEAPU8.slice(
        pointer,
        pointer + length,
      );
    } finally {
      if (pointer) pdf.pdfium.wasmExports.free(pointer);
      pdf.PDFiumExt_CloseFileWriter(writer);
    }
  });
}
