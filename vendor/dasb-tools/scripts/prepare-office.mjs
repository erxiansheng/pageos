import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
const root = resolve("output/upstream-office");
if (!existsSync(root + "/editor.html")) throw new Error("Run npm run upstream:download first");
// Patch only the shell. Native SDK/converter/format code is kept intact.
let entry = execFileSync('git',['show','HEAD:index.ts'],{cwd:root,encoding:'utf8'});
entry = entry.replace("const savedParam = params['saved'] ?? '';", "const savedParam = params['saved'] ?? '';\nconst dasbManaged = Boolean(params['dasbId'] || params['pageosFile']);");
entry = entry.replace('if (documentUrl || isEmbedded || createNewOnLoad || openLocalOnLoad || savedParam)', 'if (dasbManaged || documentUrl || isEmbedded || createNewOnLoad || openLocalOnLoad || savedParam)');
entry = entry.replace('void (async () => {', 'void (async () => {\n  if (dasbManaged) return;');
// PageOS embeds the full local editor, rather than the upstream host API mode.
entry = entry.replace("initEmbedApi();", "if (new URLSearchParams(location.search).get('pageos') !== '1') initEmbedApi();");
entry = entry.replace("initAnalytics();", "// Analytics disabled in DASB.");
entry = entry.replace("initWebMcp();", "// No automatic AI or model context integration.");
entry = entry.replace(/if \('serviceWorker' in navigator\)/g, "if (false)");
writeFileSync(root + "/index.ts", entry);
const workerFile = root + "/lib/onlyoffice/guards/x2t-worker.ts";
writeFileSync(workerFile, readFileSync(workerFile, "utf8").replace("'/sdkjs/common/wasm/x2t/x2t.worker.js'", "'/office/sdkjs/common/wasm/x2t/x2t.worker.js'"));
const integration = resolve("integrations/office.ts").replaceAll("\\", "/");
writeFileSync(root + "/dasb-entry.ts", `import './index.ts';\nimport ${JSON.stringify(integration)};\n`);
let html = readFileSync(root + "/editor.html", "utf8");
html = html.replace('src="./index.ts"', 'src="./dasb-entry.ts"');
html = html.replace(/(href|src)="\/(?!\/)/g, '$1="./');
html = html.replace('<head>', '<head><script src="/editor-loading.js" defer></script><script src="/native-bootstrap.js"></script><meta http-equiv="Content-Security-Policy" content="connect-src \'self\' blob: data:; img-src \'self\' blob: data:; frame-src \'self\' blob:;">');
writeFileSync(root + "/dasb-office.html", html);
writeFileSync(root + "/dasb.config.mjs", `import config from './vite.config.ts';\nimport {resolve} from 'node:path';\nconst c=config({command:'build',mode:'production'});\nc.plugins=c.plugins.filter(p=>p.name!=='generated-pages');\nc.build.rollupOptions.input={editor:resolve('dasb-office.html')};\nc.build.outDir='../../public/office';\nc.build.emptyOutDir=true;\nexport default c;\n`);
mkdirSync("public/office", { recursive: true });
cpSync(root + "/LICENSE", "public/office/LICENSE");
cpSync(root + "/NOTICE", "public/office/NOTICE");
