import { readFileSync, writeFileSync, mkdirSync, existsSync, cpSync, renameSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
const text = readFileSync("output/upstream-pdf/src/js/config/font-mappings.ts", "utf8");
const urls = [...new Set([...text.matchAll(/'(https:\/\/[^']+\.(?:otf|ttf))'/g)].map(m => m[1]))];
const target = "output/pdf-fonts";
mkdirSync(target, { recursive: true });
let cursor = 0;
async function download() {
  while (cursor < urls.length) {
    const original = urls[cursor++];
    const file = original.split("/").pop();
    if (existsSync(target + "/" + file)) continue;
    const url = original.replace("https://rawcdn.githack.com/", "https://raw.githubusercontent.com/");
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const part = target + "/" + file + ".part";
        await run(process.platform === "win32" ? "curl.exe" : "curl", ["--fail", "--location", "--silent", "--show-error", "--continue-at", "-", "--connect-timeout", "20", "--max-time", "300", "--output", part, attempt === 1 ? original : url]);
        const bytes = readFileSync(part);
        const signature = bytes.subarray(0, 4).toString("hex");
        if (!["4f54544f", "00010000", "74727565"].includes(signature)) throw new Error(`Invalid font: ${file}`);
        renameSync(part, target + "/" + file);
        console.log(file, bytes.length);
        error = undefined;
        break;
      } catch(e) { error = e; }
    }
    if (error) throw error;
  }
}
await Promise.all(Array.from({ length: 6 }, download));
writeFileSync(target + "/SOURCES.json", JSON.stringify(urls, null, 2));
cpSync("public/fonts/LICENSE.txt", target + "/OFL-LICENSE.txt");
console.log(`${urls.length} font sources available locally`);
