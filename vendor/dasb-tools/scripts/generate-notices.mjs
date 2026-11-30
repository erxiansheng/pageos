import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const notices = [
  "THIRD-PARTY SOFTWARE NOTICES\nGenerated from installed non-development dependencies. Font and PDF resource licenses are also stored beside those assets.\n",
];
const communityPackages=JSON.parse(await readFile('integrations/community/package-lock.json','utf8')).packages;
const allPackages={...lock.packages,...Object.fromEntries(Object.entries(communityPackages).filter(([path])=>path).map(([path,entry])=>['integrations/community/'+path,entry]))};
for (const [path, entry] of Object.entries(allPackages)) {
  if (!path || entry.dev) continue;
  try {
    const pkg = JSON.parse(await readFile(join(path, "package.json"), "utf8"));
    const files = (await readdir(path)).filter((name) =>
      /^(license|licence|copying|notice)(\.|$|-)/i.test(name),
    );
    notices.push(
      `\n${"=".repeat(72)}\n${pkg.name} ${pkg.version}\nLicense: ${pkg.license || "See package source"}\nSource: ${typeof pkg.repository === "object" ? pkg.repository.url : pkg.repository || pkg.homepage || entry.resolved || ""}\n`,
    );
    for (const file of files) {
      try {
        notices.push(file + "\n" + (await readFile(join(path, file), "utf8")));
      } catch {}
    }
  } catch {}
}
notices.push(
  "\n" +
    "=".repeat(72) +
    "\nPikado selection and magic wand algorithms\nSource: https://github.com/koneb71/pikado\n" +
    (await readFile("src/vendor/pikado/LICENSE", "utf8")),
);
await mkdir("public", { recursive: true });
const upstream = {...JSON.parse(await readFile('upstream.lock.json', 'utf8')), ...JSON.parse(await readFile('community.lock.json', 'utf8'))};
for (const [name, entry] of Object.entries(upstream)) {
  const dir = entry.vendored || (name in JSON.parse(await readFile('community.lock.json', 'utf8')) ? 'output/community-source/' + name : 'output/upstream-' + name);
  notices.push(`\n${'='.repeat(72)}\n${name}: ${entry.repository}\nCommit: ${entry.commit}\nLicense: ${entry.license}\n`);
  for (const file of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'COPYING', 'NOTICE']) {
    try { notices.push(await readFile(join(dir, file), 'utf8')); } catch {}
  }
}
try { notices.push(await readFile('public/community/midi/soundfonts/A320U-license.txt','utf8')); notices.push(await readFile('public/community/midi/soundfonts/COPYING.GPLv2','utf8')); } catch {}
try { notices.push('Community runtime package versions and licenses\n'+await readFile('public/community/package-sources.json','utf8')); } catch {}
await writeFile(
  "public/THIRD_PARTY_NOTICES.txt",
  notices.join("\n").replace(/[\t ]+$/gm, ""),
);
