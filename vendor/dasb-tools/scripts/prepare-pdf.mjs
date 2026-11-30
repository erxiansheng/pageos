import { readFileSync, writeFileSync, cpSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const root = resolve("output/upstream-pdf");
const source = file => execFileSync("git", ["show", "HEAD:" + file], { cwd: root, encoding: "utf8", maxBuffer: 20 * 1024 * 1024 });
let app = source("src/js/editcore/app.js");
app = app.replace("async function saveFile() {", "async function saveFile(options = {}) {");
app = app.replace("async function saveFile(options = {}) {\n  endEdit(true);", "async function saveFile(options = {}) {\n  if (!options.cacheOnly) endEdit(true);");
app = app.replace("state.pendingAlt = [];", "if (!options.cacheOnly) state.pendingAlt = [];");
const blobLine = "const blob = new Blob([bytes], { type: 'application/pdf' });";
const start = app.indexOf("async function saveFile(options");
const blobAt = app.indexOf(blobLine, start);
if (blobAt < 0) throw new Error("Upstream PDF save contract changed");
app = app.slice(0, blobAt) + app.slice(blobAt).replace(blobLine, blobLine + "\n  if (options.cacheOnly) return { blob, name: state.fileName, draft: dasbDraft() };");
app += `
// DASB: reuse the native serializer and preserve an in-progress text box too.
export function dasbDraft() {
  const e = state.editing;
  return e ? { html: e.editable.innerHTML, paraId: e.para?.id ?? null, box: e.para?.box,
    newGeom: e.newGeom, page: P().pageIndex } : null;
}
export async function dasbSnapshot() { if (!P()) return null; return saveFile({ cacheOnly: true }); }
export async function dasbRestoreDraft(draft) {
  if (!draft || typeof draft.html !== 'string') return;
  goToPage(draft.page || 0);
  await new Promise(r => setTimeout(r, 20));
  refreshModel();
  const para = draft.box ? state.paragraphs.find(p => p.box && Math.abs(p.box.x-draft.box.x)<2 && Math.abs(p.box.top-draft.box.top)<2) : state.paragraphs.find(p => p.id === draft.paraId);
  if (!para && !draft.newGeom) throw new Error('Cannot locate the saved text box; recovery data has been retained.');
  openEditor(para ? { para } : { newGeom: draft.newGeom });
  state.editing.editable.innerHTML = draft.html;
}
`;
writeFileSync(root + "/src/js/editcore/app.js", app);
let page = source("src/js/logic/edit-pdf-text-page.ts");
page = page.replace("async function launchEditor(file: File)", "export async function launchEditor(file: File)");
page = page.replace("await appModule.openFile(decrypted[0]);", "await appModule.openFile(decrypted[0]);\n    window.dispatchEvent(new CustomEvent('dasb:pdf-open', { detail: decrypted[0] }));");
page = page.replace("closeEditor();\n          }", "// Keep the document open after export.\n          }");
writeFileSync(root + "/src/js/logic/edit-pdf-text-page.ts", page);
const providerFile = "src/js/utils/wasm-provider.ts";
writeFileSync(root + '/src/js/sw-register.ts', '// Service worker delivery is owned by the containing DASB site.\nexport {};\n');
const i18nFile = 'src/js/i18n/i18n.ts';
let localization=source(i18nFile).replaceAll('const currentLang = getLanguageFromUrl();', "const currentLang = (window as any).dasbLanguage === 'en' ? 'en' : 'zh';");
const changeStart=localization.indexOf('export const changeLanguage ='),changeEnd=localization.indexOf('// Apply translations to all elements',changeStart);
localization=localization.slice(0,changeStart)+`export const changeLanguage=(lang:SupportedLanguage):void=>{void (window as any).DASBLocale?.set(lang==='en'?'en':'zh-CN')};\n\n`+localization.slice(changeEnd);
localization+=`\nwindow.addEventListener('dasb:language',async()=>{await initI18n();const lang=(window as any).dasbLanguage==='en'?'en':'zh';await i18next.loadLanguages(lang);if(lang!=='en')await i18next.loadNamespaces('ui');await i18next.changeLanguage(lang);applyTranslations();});\n`;
writeFileSync(root+'/'+i18nFile,localization);
writeFileSync(root + "/" + providerFile, source(providerFile).replace("return envVar || fallback;", "return new URL(envVar || fallback, location.href).href;"));
let html = source("src/pages/edit-pdf-text.html");
html = html.replace("</body>", '<script type="module" src="/dasb-entry.ts"></script></body>');
html = html.replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="connect-src \'self\' blob: data:; img-src \'self\' blob: data:; frame-src \'self\' blob:;">');
writeFileSync(root + "/src/pages/edit-pdf-text.html", html);
writeFileSync(root + "/dasb-entry.ts", `import ${JSON.stringify(resolve("integrations/pdf.ts").replaceAll("\\", "/"))};\n`);
writeFileSync(root + "/dasb.config.mjs", `import config from './vite.config.ts';\nconst c=config({command:'build',mode:'production'});\nc.build.outDir='../../public/pdf'; c.build.emptyOutDir=true;\nexport default c;\n`);
// Pin the runtime providers to same-origin copies, never to a third-party CDN.
writeFileSync(root + "/.env.production.local", "VITE_WASM_PYMUPDF_URL=/pdf/wasm/pymupdf/\nVITE_WASM_GS_URL=/pdf/wasm/gs/\nVITE_WASM_CPDF_URL=/pdf/wasm/cpdf/\nVITE_OCR_FONT_BASE_URL=/pdf/fonts\nVITE_TESSERACT_WORKER_URL=/pdf/ocr/worker.min.js\nVITE_TESSERACT_CORE_URL=/pdf/ocr/core\nVITE_TESSERACT_LANG_URL=/pdf/ocr/data\nVITE_TESSERACT_AVAILABLE_LANGUAGES=eng,chi_sim,chi_tra,osd\nVITE_USE_CDN=false\n");
mkdirSync("public/pdf", { recursive: true });
