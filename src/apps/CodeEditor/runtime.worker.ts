import type { PyodideAPI } from 'pyodide';

type RunRequest = { language: 'javascript' | 'python'; code: string };

const send = (type: 'output' | 'done' | 'error' | 'unavailable', text = '') => self.postMessage({ type, text });
const source = new URL('/code-runtime/', self.location.origin).href;
let python: Promise<PyodideAPI> | undefined;

function loadPython() {
  const entry = source + 'pyodide-browser.js';
  return import(/* @vite-ignore */ entry).then(({ loadPyodide }: typeof import('pyodide')) => loadPyodide({
    indexURL: source,
    packageBaseUrl: source,
    stdout: text => send('output', text),
    stderr: text => send('output', text),
    stdin: () => '',
  }));
}

function format(value: unknown): string {
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
}

self.addEventListener('message', async (event: MessageEvent<RunRequest>) => {
  const { language, code } = event.data;
  try {
    if (language === 'python') {
      python ??= loadPython();
      const py = await python.catch(error => {
        send('unavailable', 'Python 运行时加载失败：' + String(error));
        python = undefined;
        return undefined;
      });
      if (!py) return;
      await py.loadPackagesFromImports(code, { messageCallback: () => {} });
      // Match Python script execution so guarded entry points run.
      const globals = py.toPy({ __name__: '__main__' });
      try {
        const result = await py.runPythonAsync(code, { globals });
        if (result != null) {
          send('output', String(result));
          if (typeof result === 'object' && 'destroy' in result) result.destroy();
        }
      } finally {
        globals.destroy();
      }
    } else {
      const log = (...values: unknown[]) => send('output', values.map(format).join(' '));
      const execute = new Function('console', `"use strict"; return (async () => {\n${code}\n})();`) as (logger: { log: typeof log; info: typeof log; warn: typeof log; error: typeof log }) => Promise<unknown>;
      const result = await execute({ log, info: log, warn: log, error: log });
      if (result !== undefined) log(result);
    }
    send('done');
  } catch (error) {
    send('error', error instanceof Error ? error.message : String(error));
  }
});
