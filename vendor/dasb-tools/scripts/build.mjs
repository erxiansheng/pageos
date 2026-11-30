import { spawnSync } from "node:child_process";
import { realpathSync } from 'node:fs';
process.chdir(realpathSync(process.cwd()));
// Bound esbuild's Go worker parallelism to keep multi-engine builds usable on laptops.
const env = {
  ...process.env,
  // The full editor graph exceeds Node's default 2 GiB heap on 6 GiB runners.
  // Leave roughly 2 GiB for native workers, the launcher and the RAM checkout.
  NODE_OPTIONS: `${(process.env.NODE_OPTIONS || '').replace(/--max[-_]old[-_]space[-_]size(?:=|\s+)\d+/g, '')} --max-old-space-size=4096`.trim(),
  GOMAXPROCS: process.env.GOMAXPROCS || "2",
  GOMEMLIMIT: process.env.GOMEMLIMIT || "256MiB",
};
for (const args of [
  ["node_modules/typescript/bin/tsc", "--noEmit"],
  ["node_modules/vite/bin/vite.js", "build"],
  ["scripts/split-native-assets.mjs"],
  ["scripts/optimize-delivery.mjs"],
]) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status || 1);
}
