import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
const root = "output/upstream-pdf/";
for (const [source, dest] of [
  ["node_modules/@bentopdf/pymupdf-wasm/", "wasm/pymupdf/"],
  ["node_modules/@bentopdf/gs-wasm/assets/", "wasm/gs/"],
  ["node_modules/coherentpdf/dist/", "wasm/cpdf/"],
]) {
  mkdirSync("public/pdf/" + dest, { recursive: true });
  cpSync(root + source, "public/pdf/" + dest, { recursive: true });
}
cpSync("output/pdf-fonts", "public/pdf/fonts", { recursive: true, filter: path => !path.endsWith(".part") });
cpSync(root + "LICENSE", "public/pdf/LICENSE");
cpSync(root + "node_modules/coherentpdf/LICENSE.md", "public/pdf/wasm/cpdf/LICENSE.md");
writeFileSync("public/pdf/DASB-SOURCE.txt", "BentoPDF upstream: https://github.com/alam00000/bentopdf/tree/18c4aac8bce50cd449982d65b08f7f7abbd0e2cf\nDASB integration modifications: scripts/prepare-pdf.mjs and integrations/pdf.ts in the accompanying project source.\nAGPL-3.0-only. Original license, attribution and native editing UI retained.\n");
for (const file of readdirSync("public/pdf").filter(name => name.endsWith(".html"))) {
  const path = "public/pdf/" + file;
  writeFileSync(path, readFileSync(path, "utf8").replace("<head>", '<head><meta http-equiv="Content-Security-Policy" content="connect-src \'self\' blob: data:; img-src \'self\' blob: data:; frame-src \'self\' blob:; form-action \'none\';"><script src="/native-bootstrap.js"></script>'));
}
