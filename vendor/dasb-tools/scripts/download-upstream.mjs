import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const lock = JSON.parse(readFileSync("upstream.lock.json", "utf8"));
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
mkdirSync("output", { recursive: true });
for (const [name, entry] of Object.entries(lock)) {
  if (entry.vendored) continue;
  if (only && only !== name) continue;
  const cwd = resolve("output/upstream-" + name);
  const run = args => {
    const result = spawnSync("git", args, { cwd, stdio: "inherit" });
    if (result.status) throw new Error(`git failed for ${name}`);
  };
  if (!existsSync(cwd + "/.git")) {
    mkdirSync(cwd, { recursive: true });
    run(["init"]);
    run(["remote", "add", "origin", entry.repository]);
    run(["fetch", "--depth=1", "origin", entry.commit]);
    run(["checkout", "--detach", "FETCH_HEAD"]);
  }
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd, encoding: "utf8" }).stdout.trim();
  if (head !== entry.commit) throw new Error(`${name}: source commit differs from upstream.lock.json; refusing to overwrite it`);
  console.log(`${name}: ${head}`);
}
