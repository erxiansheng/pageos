// Cloud operations remain disabled. Emit the original operation ASTs without
// requiring a running account server during this static, guest-only build.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve, dirname } from 'node:path';
const root = resolve('output/upstream-api');
const require = createRequire(root + '/packages/hoppscotch-common/package.json');
const { parse, visit } = require('graphql');
function walk(path, suffix) {
  return readdirSync(path, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path + '/' + e.name, suffix) : e.name.endsWith(suffix) ? [path + '/' + e.name] : []);
}
const defs = new Map();
for (const pkg of ['hoppscotch-common', 'hoppscotch-selfhost-web']) {
  for (const file of walk(root + '/packages/' + pkg + '/src', '.graphql')) {
    for (const def of parse(readFileSync(file, 'utf8'), { noLocation: true }).definitions) if (def.name) defs.set(def.name.value, def);
  }
}
let result = '// Generated from pinned upstream operations and enum source. Cloud services are disabled.\n';
for (const [name, def] of defs) {
  const includes = new Map([[name, def]]);
  function dependencies(node) { visit(node, { FragmentSpread(n) { const f = defs.get(n.name.value); if (f && !includes.has(n.name.value)) { includes.set(n.name.value, f); dependencies(f); } } }); }
  dependencies(def);
  result += `export const ${name}${def.kind === 'FragmentDefinition' ? 'FragmentDoc' : 'Document'} = ${JSON.stringify({ kind: 'Document', definitions: [...includes.values()] })};\n`;
  const normalized = name.replace(/[A-Z]+(?=[A-Z][a-z]|$)/g, part => part[0] + part.slice(1).toLowerCase()).replace(/^./, c => c.toUpperCase());
  if (normalized !== name) result += `export const ${normalized}${def.kind === 'FragmentDefinition' ? 'FragmentDoc' : 'Document'} = ${name}${def.kind === 'FragmentDefinition' ? 'FragmentDoc' : 'Document'};\n`;
}
const enums = new Map();
for (const file of walk(root + '/packages/hoppscotch-backend/src', '.ts')) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/export enum (\w+)\s*\{([^}]+)\}/g)) {
    const values = [...m[2].matchAll(/(\w+)\s*=\s*['"]([^'"]+)['"]/g)];
    if (values.length) enums.set(m[1], Object.fromEntries(values.map(v => [v[1].toLowerCase().replace(/(^|_)(\w)/g, (_, p, c) => c.toUpperCase()), v[2]])));
  }
}
for (const [name, values] of enums) result += `export const ${name} = ${JSON.stringify(values)};\n`;
for (const target of ['packages/hoppscotch-common/src/helpers/backend/graphql.ts', 'packages/hoppscotch-selfhost-web/src/api/generated/graphql.ts']) {
  mkdirSync(dirname(root + '/' + target), { recursive: true });
  writeFileSync(root + '/' + target, result);
}
console.log(`Generated ${defs.size} original GraphQL documents and ${enums.size} enums`);
