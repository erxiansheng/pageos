import { runMindMap, type MindMapAction } from './mindMapWorkflow';
import { runSheet, type SheetAction, type StepReporter } from './sheetWorkflow';
import type { CodeRunResult } from '@/types/app.types';
import { appRegistry } from '@/apps/registry';
import { fsApi } from '@/api/fs.api';
import { appTool } from '@/lib/assistantAppTools';
import { fsBus } from '@/lib/fsBus';
import { codeLanguage } from '@/lib/codeFiles';
import type { useOpenApp } from '@/hooks/useOpenApp';
import { useWindowStore } from '@/store/window.store';

type AppAction = { type: 'open' | 'focus' | 'minimize' | 'maximize' | 'close'; app: string };
export type CodeAction = { type: 'code'; name: string; code: string; run: boolean; expectOutput?: boolean };
type RequestUrlAction = { type: 'request-url'; url: string };
export type AssistantAction = AppAction | CodeAction | SheetAction | RequestUrlAction | MindMapAction;

const appActions = new Set(['open', 'focus', 'minimize', 'maximize', 'close']);

const aliases: Record<string, string> = {
  '接口调试工具': 'dasb-api', 'api 调试': 'dasb-api', hoppscotch: 'dasb-api',
  ps: 'dasb-image', photoshop: 'dasb-image', 'vs code': 'vscode', 'visual studio code': 'vscode',
  '代码编辑器': 'vscode', '编辑器': 'vscode', '代码': 'vscode', '编程': 'vscode',
  '表格': 'wps-excel', '电子表格': 'wps-excel', excel: 'wps-excel', 'wps 表格': 'wps-excel',
  '文档': 'wps-word', word: 'wps-word', 'wps 文字': 'wps-word',
  '文件': 'file-explorer', '资源管理器': 'file-explorer', '系统设置': 'settings',
  '浏览器': 'browser', '便签': 'sticky-notes', '计算机': 'calculator', cs: 'cs16',
};

export function resolveApp(name: string) {
  const key = name.trim().toLowerCase().replace(/^[「“"'『]+|[」”"'』]+$/g, '').replace(/(?:应用|软件|窗口)$/u, '').trim();
  if (Object.hasOwn(aliases, key)) return aliases[key];
  return Object.values(appRegistry).find(app =>
    app.id === key || app.name.toLowerCase() === key ||
    app.name.toLowerCase().replace(/(?:应用|软件|窗口)$/u, '') === key)?.id;
}

const commands = { 打开: 'open', 启动: 'open', 进入: 'open', 切换到: 'focus', 最小化: 'minimize', 最大化: 'maximize', 关闭: 'close' } as const;
const commandPattern = /^(?:请(?:帮我)?|帮我|麻烦(?:你)?|给我)?\s*(打开|启动|进入|切换到|最小化|最大化|关闭)\s*/u;

export function explicitAppActions(text: string): AppAction[] {
  const phrases = text.replace(/[。！!]+$/, '').split(/\s*(?:，?然后|，?接着|以及|和|、|，|,|；|;)\s*/u);
  if (phrases.length > 6) return [];
  const plan: AppAction[] = [];
  let type: AppAction['type'] | undefined;
  for (const phrase of phrases) {
    const match = commandPattern.exec(phrase);
    if (match) type = commands[match[1] as keyof typeof commands];
    const app = resolveApp(phrase.slice(match?.[0].length ?? 0));
    if (!type || !app) return [];
    plan.push({ type, app });
  }
  return plan;
}

export function wantsAppAction(text: string) {
  return commandPattern.test(text) || /^(?:请|帮我|麻烦).{0,10}(?:打开|启动|切换到|最小化|最大化|关闭)/u.test(text);
}

export function requestUrlAction(text: string): RequestUrlAction | 'missing-url' | undefined {
  if (!/(?:接口调试|api\s*调试|hoppscotch)/i.test(text) ||
    !/(?:url|(?:请求)?地址|endpoint)/i.test(text) ||
    !/(?:改|换|设|填|更新|替换|change|update|set)/i.test(text)) return;

  if (/^(?:请问\s*)?(?:怎么|如何|how\s+(?:do|to))/i.test(text) || /(?:不要|不用|别|无需)\s*(?:改|换|设|填|更新|替换)/u.test(text)) return;

  const destination = text.split(/(?:改|换|设|填|更新|替换)(?:成|为|到)|(?:url|地址|endpoint)\s*(?:为|[:：])/i).at(-1) ?? text;
  const explicit = destination.match(/[a-z][a-z0-9+.-]*:\/\/[^\s，。！？；、”」"'<>]+/i)?.[0];
  const address = explicit?.replace(/[.,;]+$/, '') ??
    destination.match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s，。！？；、”」"'<>]*)?/i)?.[0] ??
    (/百度/.test(destination) ? 'www.baidu.com' : undefined);

  if (address) {
    try {
      const url = new URL(explicit ? address : 'https://' + address);
      if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return { type: 'request-url', url: url.href };
    } catch { /* Ask for a valid URL below. */ }
  }
  return 'missing-url';
}

export function codeRequest(text: string): Omit<CodeAction, 'code'> | undefined {
  const name = text.match(/\b([\w-]+\.(?:py|js))\b/i)?.[1];
  if (!/(?:写|生成|编写|新建|创建|write|generate|create)/i.test(text) ||
    !/(?:代码|脚本|程序|文件|python|javascript|code|script)/i.test(text)) return;
  const python = name ? name.toLowerCase().endsWith('.py') : /(?:python|\.py\b)/i.test(text);
  if (!name && !python && !/(?:javascript|\bjs\b|代码|脚本|程序|\bscript\b|\bcode\b)/i.test(text)) return;
  return { type: 'code', expectOutput: /(?:打印|输出|\bprint\b|console\.log)/i.test(text), name: name ?? (python ? 'assistant.py' : 'assistant.js'), run: /(?:运行|执行|\brun\b|\bexecute\b)/i.test(text) && !/(?:不要|无需|不用|不必|不需要)\s*(?:自动)?(?:运行|执行)/.test(text) };
}

export function readGeneratedCode(answer: string): string | undefined {
  const normalize = (source: string) => source.replace(/^\uFEFF/, '').trimEnd()
    .replace(/^\s*```(?:python|py|javascript|js)?[ \t]*\r?\n/i, '').replace(/(?:\r?\n[ \t]*)?```$/, '');
  const json = answer.trim().replace(/^```json\s*|\s*```$/gi, '');

  try {
    const data: unknown = JSON.parse(json);
    if (data && typeof data === 'object' && 'code' in data && typeof data.code === 'string') return normalize(data.code);
  } catch { /* Some remote providers use code fences. */ }
  const fenced = answer.match(/`{3}(?:python|py|javascript|js)?\s*\n([\s\S]+?)`{3}/i)?.[1];
  return fenced === undefined ? undefined : normalize(fenced);
}

export const actionSchema = {
  type: 'object',
  properties: {
    actions: { type: 'array', maxItems: 6, items: {
      type: 'object',
      properties: { type: { enum: [...appActions] }, app: { enum: Object.keys(appRegistry) } },
      required: ['type', 'app'], additionalProperties: false,
    } },
  },
  required: ['actions'], additionalProperties: false,
};

export function assistantPrompt(plan: boolean) {
  if (!plan) return '你是 大聪明OS 助手，默认用中文。直接回答用户，不要输出内部指令或声称已操作系统。';
  const apps = Object.values(appRegistry).map(app => app.id + '=' + app.name).join('，');
  return '根据用户指令选择应用操作。只输出 JSON 对象 {"actions":[{"type":"open","app":"vscode"}]}。' +
    '允许 open、focus、minimize、maximize、close。每次最多六项。无法确定时返回 {"actions":[]}。应用列表：' + apps;
}

export function readActions(answer: string): AssistantAction[] {
  try {
    const text = answer.trim().replace(/^\x60{3}(?:json|dasbos)?\s*|\s*\x60{3}$/gi, '');
    const result: unknown = JSON.parse(text);
    if (!result || typeof result !== 'object' || !('actions' in result) || !Array.isArray(result.actions) || result.actions.length > 6) return [];
    const plan: AppAction[] = [];
    for (const action of result.actions) {
      if (!action || !appActions.has(action.type) || typeof action.app !== 'string' || !Object.hasOwn(appRegistry, action.app)) return [];
      plan.push({ type: action.type, app: action.app });
    }
    return plan;
  } catch { return []; }
}

// Hide legacy protocol fragments as well as new model-generated tool internals.
export function visibleReply(answer: string) {
  return answer.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').replace(/(?:^|\n)\s*(?:\[(?:Open|Close|Focus)\]|<(?:tool_call|function)|\x60{3}(?:dasbos|json)|\{\s*"(?:type|actions|app)")[\s\S]*$/i, '').trim();
}
const actionLabels = { open: '打开', focus: '切换到', minimize: '最小化', maximize: '最大化', close: '关闭' };

export function describeAction(action: AssistantAction) {
  if (action.type === 'mindmap') return '创建思维导图 · ' + action.name;
  if (action.type === 'request-url') return '修改接口调试请求地址';
  if (action.type === 'sheet') return '填写并保存 ' + action.name;
  return action.type === 'code' ? `${action.run ? '创建并运行' : '创建并打开'} ${action.name}` :
    `${actionLabels[action.type]} ${appRegistry[action.app].name}`;
}

export async function applyAssistantAction(action: AssistantAction, openApp: ReturnType<typeof useOpenApp>, signal: AbortSignal, report: StepReporter,
  repair: (action: CodeAction, error: string, signal: AbortSignal, attempt: number) => Promise<string | undefined>) {
  if (action.type === 'mindmap') return runMindMap(action, openApp, signal, report);
  if (action.type === 'sheet') return runSheet(action, openApp, signal, report);
  if (action.type === 'request-url') {
    const state = useWindowStore.getState();
    const target = state.windows.filter(win => win.appId === 'dasb-api' && !win.isClosing).sort((a, b) => b.zIndex - a.zIndex)[0];
    if (target?.state === 'minimized' || target?.isMinimizing) state.restoreWindow(target.id);
    else if (target) state.focusWindow(target.id);
    const id = target?.id ?? openApp('dasb-api');
    if (!id) throw new Error('无法打开接口调试。');
    const actual = await appTool(id, 'api.set-request-url', action.url, signal);
    if (actual !== action.url) throw new Error('请求地址读回结果不一致。');
    return actual;
  }
  if (action.type === 'code') {
    const mimeType = codeLanguage(action.name) === 'python' ? 'text/x-python' : 'text/javascript';
    const file = await fsApi.upload('/Documents', action.name, action.code, mimeType);
    if (!file) throw new Error('无法新建代码文件。');
    fsBus.emit('/Documents');
    const initialFile = { uuid: file.uuid, name: file.name, content: action.code, mimeType };
    signal.throwIfAborted();
    if (!action.run) {
      openApp('vscode', { initialFile });
      return file.name;
    }
    let windowId: string | undefined;
    let result = await new Promise<CodeRunResult>((resolve, reject) => {
      const finish = (result: CodeRunResult) => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        resolve(result);
      };
      const abort = () => {
        clearTimeout(timeout);
        reject(signal.reason);
      };
      const timeout = setTimeout(() => finish({ ok: false, output: '等待代码工作台结果超时。' }), 55_000);
      signal.addEventListener('abort', abort, { once: true });
      windowId = openApp('vscode', { initialFile, assistantRun: true, assistantRunSignal: signal, onAssistantRunResult: finish });
      if (!windowId) finish({ ok: false, output: '无法打开代码工作台。' });
    });
    const expectOutput = action.expectOutput;
    function verifyOutput(result: CodeRunResult): CodeRunResult {
      if (result.ok && expectOutput && !result.output) {
        return { ok: false, programError: true, output: '程序已结束，但没有打印用户要求的结果。请调用程序的入口并打印结果。' };
      }
      return result;
    }
    result = verifyOutput(result);
    let code = action.code;
    for (let attempt = 1; windowId && !result.ok && result.programError && attempt <= 2; attempt++) {
      signal.throwIfAborted();
      const label = `第 ${attempt} 次修复并重跑`;
      report(label, 'running', result.output.slice(-280));
      try {
        const corrected = await repair({ ...action, code }, result.output, signal, attempt);
        if (!corrected || corrected === code) {
          report(label, 'error', '模型未生成有效的新版本。');
          continue;
        }
        result = verifyOutput(await appTool(windowId, 'code.retry', { uuid: file.uuid, expected: code, code: corrected }, signal) as CodeRunResult);
        code = corrected;
        report(label, result.ok ? 'done' : 'error', result.output.slice(-280));
      } catch (error) {
        report(label, 'error', error instanceof Error ? error.message : '无法重跑');
        signal.throwIfAborted();
        break;
      }
    }
    return { ...result, fileName: file.name };
  }
  if (action.type === 'open') {
    openApp(action.app);
    return appRegistry[action.app].name;
  }
  const state = useWindowStore.getState();
  const target = state.windows.filter(win => win.appId === action.app && !win.isClosing).sort((a, b) => b.zIndex - a.zIndex)[0];
  if (!target) throw new Error(`${appRegistry[action.app].name} 还没有打开。`);
  if (action.type === 'focus') {
    if (target.state === 'minimized' || target.isMinimizing) state.restoreWindow(target.id);
    else state.focusWindow(target.id);
  }
  if (action.type === 'minimize') state.minimizeWindow(target.id);
  if (action.type === 'maximize' && target.state !== 'maximized') state.maximizeWindow(target.id);
  if (action.type === 'close') state.closeWindow(target.id);
  return target.title;
}
