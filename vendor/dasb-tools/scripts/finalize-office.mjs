import { readFileSync, writeFileSync, cpSync, existsSync, rmSync } from "node:fs";
import { brotliDecompressSync, gzipSync } from "node:zlib";
const dir = "public/office/sdkjs/common/wasm/x2t/";
// A portable streaming gzip payload avoids host-specific Content-Encoding
// configuration and keeps the 42 MB WASM below static-host per-file limits.
writeFileSync(dir + "x2t.wasm.gz.bin", gzipSync(brotliDecompressSync(readFileSync(dir + "x2t.wasm.br")), { level: 9 }));
const original = readFileSync("output/upstream-office/public/sdkjs/common/wasm/x2t/x2t_helper.js", "utf8");
if (!original.includes("return fetch(wasmPath).then(")) throw new Error("Upstream WASM loader changed");
writeFileSync(dir + "x2t_helper.js", original.replaceAll("x2t.wasm.br", "x2t.wasm.gz.bin")
  .replace("return fetch(wasmPath).then(", `return fetch(wasmPath).then(function (response) {
    if (!response.ok) return response;
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip')), {
      status: response.status, headers: { 'Content-Type': 'application/wasm' }
    });
  }).then(`));
writeFileSync(dir + "x2t.worker.js", readFileSync("output/upstream-office/public/sdkjs/common/wasm/x2t/x2t.worker.js", "utf8").replaceAll("x2t.wasm.br", "x2t.wasm.gz.bin"));
// Remove only this script's obsolete generated copy from the checked output.
if (existsSync(dir + "x2t.wasm")) rmSync(dir + "x2t.wasm");
for (const name of ["LICENSE", "NOTICE"]) cpSync("output/upstream-office/" + name, "public/office/" + name);
