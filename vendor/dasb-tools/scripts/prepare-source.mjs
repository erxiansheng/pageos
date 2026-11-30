import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, cpSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
const lock = {...JSON.parse(readFileSync('upstream.lock.json', 'utf8')), ...JSON.parse(readFileSync('community.lock.json', 'utf8'))};
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).split('\0').filter(Boolean);
const archive = {};
for (const path of files) {
  if (!existsSync(path) || path.startsWith('public/corresponding-source') || path.endsWith('.env')) continue;
  archive[path] = new Uint8Array(readFileSync(path));
}
archive['BUILD-SOURCE.txt'] = strToU8('DASB corresponding integration source.\nRun npm ci, npm run upstream:build, npm run build using Node 24+.\nupstream.lock.json pins the exact upstream source commits. Build scripts retrieve those public sources and apply the included integration changes.\nUpstream AGPL/MIT licenses and notices remain applicable; see each linked repository and vendor LICENSE.\n');
writeFileSync('public/corresponding-source.zip', zipSync(archive, { level: 6 }));
let cards = '<li><a href="/community/package-sources.json">组件运行版本、许可证与来源</a> · <a href="/THIRD_PARTY_NOTICES.txt">完整第三方声明</a></li>';
for (const [name, entry] of Object.entries(lock)) {
  const url = entry.repository.replace(/\.git$/, '') + '/tree/' + (entry.runtimeCommit || entry.commit);
  cards += `<li><strong>${name}</strong> · ${entry.license || '许可文件见原项目'} <a href="${url}">原始源码</a><br><code>${entry.runtimeCommit || entry.commit}</code></li>`;
}
writeFileSync('public/source.html', `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>开源软件与源码 · 大聪明办公站</title><style>body{max-width:850px;margin:64px auto;padding:24px;font:16px/1.8 system-ui;color:#24324a;background:#f7f9ff}a{color:#325bfa}li{margin:20px 0}code{font-size:12px;overflow-wrap:anywhere}</style><a href="/">返回办公站</a><h1>开源软件与源码</h1><p>编辑器保留原项目的版权、许可及署名。Word 和 PDF 编辑器包含 AGPL 软件，其对应源码和本站集成修改可在下面获取。</p><p><a href="/corresponding-source.zip" download>下载集成源码与构建脚本</a> · <a href="/THIRD_PARTY_NOTICES.txt">第三方软件声明</a> · <a href="/office/LICENSE">Office 许可</a> · <a href="/pdf/LICENSE">PDF 许可</a></p><ul>${cards}</ul></html>`);
writeFileSync('public/source.html',readFileSync('public/source.html','utf8').replace('<html lang="zh-CN">','<html lang="zh-CN"><head><script src="/native-bootstrap.js"></script>').replace('</style>','</style></head><body data-dasb-ui>').replace('</html>','</body></html>'));
console.log('Corresponding integration source and upstream source links prepared');
