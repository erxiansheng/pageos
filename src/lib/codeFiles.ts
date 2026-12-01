const modes: Record<string, string> = {
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', mts: 'typescript', json: 'json',
  htm: 'html', html: 'html', css: 'css', md: 'markdown', markdown: 'markdown', py: 'python', go: 'go',
  rs: 'rust', sh: 'shell', zsh: 'shell', bash: 'shell', yaml: 'yaml', yml: 'yaml', xml: 'xml', sql: 'sql', toml: 'ini', ini: 'ini', cpp: 'cpp', c: 'cpp', cs: 'csharp', java: 'java', rb: 'ruby', php: 'php', vue: 'html', scss: 'scss', less: 'less',
};
export const codeLanguage = (name: string) => modes[name.split('.').at(-1)?.toLowerCase() ?? ''] ?? 'plaintext';

export function isCodeFile(name: string) {
  const language = codeLanguage(name);
  return language !== 'plaintext' && language !== 'markdown';
}
