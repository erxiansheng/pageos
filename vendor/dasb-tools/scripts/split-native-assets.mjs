import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync, unlinkSync } from "node:fs";
import { resolve, relative } from "node:path";
import { createHash } from "node:crypto";
const root = resolve("dist"), limit = 20 * 1024 * 1024, assets = {};
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const file = resolve(dir, name);
    const info = statSync(file);
    if (info.isDirectory()) { if (name !== "__native-assets") walk(file); continue; }
    if (info.size <= limit) continue;
    const bytes = readFileSync(file), hash = createHash("sha256").update(bytes).digest("hex");
    const parts = [];
    mkdirSync(resolve(root, "__native-assets"), { recursive: true });
    for (let at = 0, index = 0; at < bytes.length; at += limit, index++) {
      const chunk = bytes.subarray(at, at + limit), name = `${hash}.${index}.bin`;
      writeFileSync(resolve(root, "__native-assets", name), chunk);
      parts.push({ url: "/__native-assets/" + name, size: chunk.length });
    }
    const path = "/" + relative(root, file).replaceAll("\\", "/");
    assets[path] = { size: bytes.length, type: file.endsWith(".wasm") ? "application/wasm" : "application/octet-stream", parts };
    unlinkSync(file); // Only this validated file inside dist; never source files.
    console.log(`Native asset split: ${path} (${parts.length} parts)`);
  }
}
walk(root);
writeFileSync(resolve(root, "native-sw.js"), readFileSync("public/native-sw.js", "utf8").replace("/*__NATIVE_ASSETS__*/{}", JSON.stringify(assets)));
writeFileSync(resolve(root, "native-assets.json"), JSON.stringify(assets, null, 2));
