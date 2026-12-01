import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker.js?worker';
import JsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker.js?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker.js?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker.js?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker.js?worker';

globalThis.MonacoEnvironment = {
  getWorker(_, label) {
    switch (label) {
      case 'javascript':
      case 'typescript': return new JsWorker();
      case 'json': return new JsonWorker();
      case 'css':
      case 'scss':
      case 'less': return new CssWorker();
      case 'html':
      case 'handlebars':
      case 'razor': return new HtmlWorker();
      default: return new EditorWorker();
    }
  },
};
